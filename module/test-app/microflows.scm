;; Every document twice: with the Epistola module, and with the Generate document activity of Mendix itself. The tests
;; compare the two. TestEndpoint.java runs these microflows; Language is the empty text when a test asks for none.

(define (symbol . parts) (string->symbol (apply string-append parts)))

(define (numbered steps)
  (let loop ((rest steps) (number 1))
    (if (null? rest) '() (cons (cons number (car rest)) (loop (cdr rest) (+ number 1))))))

(define (test-flow! name . steps)
  (create-microflow! 'Policy
    `(microflow ,name (parameter Language String) (returns Policy.PolicyDocument) ,@(numbered steps))))

(define (generate-in language document . inputs)
  `(java-action Epistola.GenerateDocument
     (Document ,(string-append "'" document "'"))
     (InputObject ,(car inputs)) (SecondInputObject ,(cadr inputs)) (InputList ,(car (cddr inputs)))
     (Target "$File") (Language ,language)))
(define (generate document . inputs) (apply generate-in "$Language" document inputs))

(create-microflow! 'Policy
  '(microflow SUB_Policy_Create
    (returns Policy.Policy)
    (1 create Customer Policy.BusinessCustomer
       (set Policy.Customer.FullName "'Sanne de Vries'") (set Policy.Customer.BirthDate "parseDateTimeUTC('1984-05-01', 'yyyy-MM-dd')") (set Policy.Customer.Address "'Voorbeeldstraat 12'")
       (set Policy.Customer.PostalCode "'3511 AB'") (set Policy.Customer.City "'Utrecht'") (commit))
    (2 create Policy Policy.Policy
       (set Policy.Policy.PolicyNumber "'2027-0042'")
       ;; Half past eleven in the evening in London is the next day in Amsterdam and Tokyo.
       (set Policy.Policy.StartDate "parseDateTimeUTC('2027-01-04 23:30', 'yyyy-MM-dd HH:mm')")
       (set Policy.Policy.TotalPremium "1810.5") (set Policy.Policy.Frequency "Policy.Frequency.Yearly")
       (set Policy.Policy.AutoRenew "true")
       (set Policy.Policy.Remarks "'<p>Thank you, <b>Sanne</b> &amp; co.</p><ul><li>Café cover</li></ul>'")
       (set Policy.Policy_Customer "$Customer") (commit))
    (3 create Storm Policy.Coverage (set Policy.Coverage.Name "'Storm'") (set Policy.Coverage.InsuredAmount "125000")
       (set Policy.Coverage.Premium "610.5") (set Policy.Coverage.SortOrder "2") (set Policy.Coverage_Policy "$Policy") (commit))
    (4 create Fire Policy.Coverage (set Policy.Coverage.Name "'Fire'") (set Policy.Coverage.InsuredAmount "350000")
       (set Policy.Coverage.Premium "1200") (set Policy.Coverage.SortOrder "1") (set Policy.Coverage_Policy "$Policy") (commit))
    (5 create Old Policy.Claim (set Policy.Claim.ClaimNumber "'S-1001'") (set Policy.Claim.Amount "320")
       (set Policy.Claim.ReportedOn "parseDateTimeUTC('2026-03-02 10:00', 'yyyy-MM-dd HH:mm')") (set Policy.Claim_Policy "$Policy") (commit))
    (6 create New Policy.Claim (set Policy.Claim.ClaimNumber "'S-1002'") (set Policy.Claim.Amount "1250.75")
       (set Policy.Claim.ReportedOn "parseDateTimeUTC('2026-11-20 10:00', 'yyyy-MM-dd HH:mm')") (set Policy.Claim_Policy "$Policy") (commit))
    (7 end "$Policy")))

(define file '(create File Policy.PolicyDocument))
(define policy '(call Policy.SUB_Policy_Create (result Policy)))
(define (generate-with-mendix document)
  `(action (Microflows$GenerateDocumentAction (fileVariableName "File") (documentType PDF)
             (documentTemplate ,(symbol "Policy." document))
             (parameterMappings (DocumentTemplateParameterMapping (widgetName "dataViewPolicy") (argument "$Policy"))))))
(define customer '(retrieve Customer (over Policy Policy.Policy_Customer)))
(define policies '(retrieve Policies (over Customer Policy.Policy_Customer)))

(for-each
  (lambda (document)
    (test-flow! (symbol "Epistola_" document)
      policy file (generate (string-append "Policy." document) "$Policy" "empty" "empty") '(end "$File"))
    (test-flow! (symbol "Mendix_" document)
      policy file (generate-with-mendix document) '(end "$File")))
  '("PolicySchedule" "ClaimOverview" "RenewalLetter"))

(test-flow! 'Epistola_CustomerOverview
  policy customer policies file
  (generate "Policy.CustomerOverview" "$Customer" "empty" "$Policies") '(end "$File"))
(test-flow! 'Mendix_CustomerOverview
  policy customer policies file
  '(action (Microflows$GenerateDocumentAction (fileVariableName "File") (documentType PDF)
             (documentTemplate Policy.CustomerOverview)
             (parameterMappings
               (DocumentTemplateParameterMapping (widgetName "dataViewCustomer") (argument "$Customer"))
               (DocumentTemplateParameterMapping (widgetName "grid") (argument "$Policies")))))
  '(end "$File"))

;; What can go differently.
(test-flow! 'Epistola_SecondObject
  policy customer policies file
  (generate "Policy.CustomerOverview" "empty" "$Customer" "$Policies") '(end "$File"))
(test-flow! 'Epistola_EmptyPolicy
  '(create Policy Policy.Policy) file (generate "Policy.PolicySchedule" "$Policy" "empty" "empty") '(end "$File"))
(test-flow! 'Epistola_NamedFile
  policy '(create File Policy.PolicyDocument (set System.FileDocument.Name "'My policy.pdf'"))
  (generate "Policy.PolicySchedule" "$Policy" "empty" "empty") '(end "$File"))
(test-flow! 'Epistola_NoObject
  file (generate "Policy.PolicySchedule" "empty" "empty" "empty") '(end "$File"))
(test-flow! 'Epistola_WrongObject
  policy customer file (generate "Policy.PolicySchedule" "$Customer" "empty" "empty") '(end "$File"))
(test-flow! 'Epistola_NoTarget
  policy '(retrieve File (from Policy.PolicyDocument) (where "[Name = 'none']") (first))
  (generate "Policy.PolicySchedule" "$Policy" "empty" "empty") '(end "$File"))
(test-flow! 'Epistola_UnknownDocument
  policy file (generate "Policy.Unknown" "$Policy" "empty" "empty") '(end "$File"))
(test-flow! 'Epistola_PathAsDocument
  policy file (generate "../../model/metadata" "$Policy" "empty" "empty") '(end "$File"))

;; A letter that was set up in the app, see letters.scm.
(test-flow! 'Letter_Welcome
  policy file (generate "welcome-letter" "$Policy" "empty" "empty") '(end "$File"))
(test-flow! 'Letter_Incomplete
  '(create Policy Policy.Policy (set Policy.Policy.PolicyNumber "'2027-0042'"))
  file (generate "welcome-letter" "$Policy" "empty" "empty") '(end "$File"))
(test-flow! 'Letter_Unknown
  policy file (generate "unknown-letter" "$Policy" "empty" "empty") '(end "$File"))
(test-flow! 'Letter_WrongObject
  policy customer file (generate "welcome-letter" "$Customer" "empty" "empty") '(end "$File"))
;; As when a new version of the app no longer has an attribute.
(test-flow! 'Letter_Outdated
  policy file
  '(retrieve Subject (from Epistola.Subject) (where "[Entity = 'Policy.Policy']") (first))
  '(create Letter Epistola.Letter (set Epistola.Letter.Name "'Outdated letter'") (set Epistola.Letter.Key "'outdated-letter'")
     (set Epistola.Letter.Catalog "'insurer-letters'") (set Epistola.Letter.Template "'welcome-letter'") (set Epistola.Letter_Subject "$Subject") (commit))
  '(create Gone Epistola.Source (set Epistola.Source.Path "'Policy.Policy.Adviser'") (set Epistola.Source.Kind "'TEXT'")
     (set Epistola.Source_Subject "$Subject") (commit))
  '(create Field Epistola.LetterField (set Epistola.LetterField.Path "'adviser'") (set Epistola.LetterField.Label "'Adviser'")
     (set Epistola.LetterField.FieldType "'TEXT'") (set Epistola.LetterField_Letter "$Letter") (set Epistola.LetterField_Source "$Gone") (commit))
  (generate "outdated-letter" "$Policy" "empty" "empty") '(end "$File"))

(create-java-action! 'Policy '(java-action StartTestEndpoint (returns Boolean)))
