;; What people see: the policies, and one policy with its letters.

(allow-marketplace-writes ; In Studio Pro: turn off "Imported module" in the settings of the module. Newer versions show it read-only.
  (for-each (lambda (page) (change-layout! page 'Policy.App)) '(Epistola.Letter_Overview Epistola.Letter_Edit)))

(create-page! 'Policy
  `(page Policy.Policy_View (layout Policy.App) (parameter Policy Policy.Policy) (title "Policy")
     (placeholder Main
       ,(in-grid 'policyGrid
         '(action-button backToPolicies "Policies" (show-page-action Policy.Policy_Overview) (class "back"))
         '(data-view policyView (parameter-source Policy Policy.Policy)
           (container policyHeader
             (container policyTitle
               (dynamic-text policyHeading "Policy {1}" Policy.Policy.PolicyNumber h1)
               (dynamic-text policySubtitle "{1}, {2}" (path Policy.Policy_Customer Policy.Customer Policy.Customer.FullName)
                 (path Policy.Policy_Customer Policy.Customer Policy.Customer.City) paragraph))
             (class "page-header"))
           (layout-grid policyColumns (layout-grid-row
             (layout-grid-column 8
               (container lettersPanel
                 (container lettersTitle
                   (dynamic-text lettersHeading "Letters" h2)
                   (action-button newLetter "New letter" (microflow-action Policy.ACT_PolicyDocument_Create (Policy (page-parameter Policy))) primary)
                   (class "panel-title"))
                 (list-view documents (microflow-source Policy.DS_PolicyDocument_ByPolicy (Policy (page-parameter Policy)))
                   (container documentLine
                     (container documentPaper (class "paper"))
                     (container documentText
                       (dynamic-text documentName "{1}" Epistola.Document.LetterName paragraph)
                       (dynamic-text documentDate "{1}" (format System.FileDocument.createdDate "d MMMM yyyy, HH:mm") paragraph (class "quiet"))
                       (dynamic-text documentProblem "{1}" Epistola.Document.Problem paragraph (class "text-danger"))
                       (class "main"))
                     (dynamic-text documentStatus "{1}" Epistola.Document.Status (class "epistola-status"))
                     (action-button openDocument "Open" (microflow-action Policy.ACT_PolicyDocument_Open (Document (list-row documents))))
                     (action-button continueDocument "Continue" (nanoflow-action Epistola.ACT_Document_Continue (Document (list-row documents))))
                     (class "line"))
                   (class "lines"))
                 (dynamic-text noDocuments "No letters yet." paragraph (class "none"))
                 (class "panel"))
               (container coveragePanel
                 (container coverageTitle
                   (dynamic-text coverageHeading "Cover" h2)
                   (dynamic-text coverageTotal "€ {1} {2}" (format Policy.Policy.TotalPremium (decimal-precision 2) (group-digits #t)) Policy.Policy.Frequency (class "amount"))
                   (class "panel-title"))
                 (list-view coverages (database-source Policy.Coverage "[Policy.Coverage_Policy = $Policy]" (sort Policy.Coverage.SortOrder))
                   (container coverageLine
                     (container coverageText (dynamic-text coverageName "{1}" Policy.Coverage.Name paragraph)
                       (dynamic-text coverageInsured "Insured for € {1}" (format Policy.Coverage.InsuredAmount (decimal-precision 0) (group-digits #t)) paragraph (class "quiet"))
                       (class "main"))
                     (dynamic-text coveragePremium "€ {1}" (format Policy.Coverage.Premium (decimal-precision 2) (group-digits #t)) (class "amount"))
                     (class "line"))
                   (class "lines"))
                 (class "panel"))
               (container claimPanel
                 (container claimTitle (dynamic-text claimHeading "Claims" h2) (class "panel-title"))
                 (list-view claims (database-source Policy.Claim "[Policy.Claim_Policy = $Policy]" (sort Policy.Claim.ReportedOn descending))
                   (container claimLine
                     (container claimText (dynamic-text claimNumber "{1}" Policy.Claim.ClaimNumber paragraph)
                       (dynamic-text claimReported "Reported on {1}" (format Policy.Claim.ReportedOn "d MMMM yyyy") paragraph (class "quiet"))
                       (class "main"))
                     (dynamic-text claimAmount "€ {1}" (format Policy.Claim.Amount (decimal-precision 2) (group-digits #t)) (class "amount"))
                     (class "line"))
                   (class "lines"))
                 (dynamic-text noClaims "No claims on this policy." paragraph (class "none"))
                 (class "panel")))
             (layout-grid-column 4
               (container holderPanel
                 (container holderTitle (dynamic-text holderHeading "Policyholder" h2) (class "panel-title"))
                 (data-view customerView (association-source Policy.Policy_Customer Policy.Customer)
                   (container holderAddress
                     (dynamic-text customerName "{1}" Policy.Customer.FullName paragraph)
                     (dynamic-text customerAddress "{1}" Policy.Customer.Address paragraph)
                     (dynamic-text customerCity "{1} {2}" Policy.Customer.PostalCode Policy.Customer.City paragraph)
                     (dynamic-text customerBorn "Born on {1}" (format Policy.Customer.BirthDate "d MMMM yyyy") paragraph (class "quiet"))
                     (class "address")))
                 (class "panel"))
               (container factsPanel
                 (container factsTitle (dynamic-text factsHeading "Policy" h2) (class "panel-title"))
                 (container facts
                   (container startFact (dynamic-text startLabel "Start date" paragraph (class "quiet"))
                     (dynamic-text startValue "{1}" (format Policy.Policy.StartDate "d MMMM yyyy") paragraph (class "value")))
                   (container renewalFact (dynamic-text renewalLabel "Automatic renewal" paragraph (class "quiet"))
                     (dynamic-text renewalValue "{1}" Policy.Policy.AutoRenew paragraph (class "value")))
                   (class "facts"))
                 (class "panel"))))))))))
(for-each (lambda (entry) (set-widget! (widget 'Policy.Policy_View (car entry)) (cadr entry)))
  '((documentProblem (visible "$currentObject/Problem != empty"))
    (openDocument (visible-when Epistola.Document.Status Done))
    (continueDocument (visible-when Epistola.Document.Status Waiting))
    (customerBorn (visible "$currentObject/BirthDate != empty"))
    (documents (pageSize 50)) (coverages (pageSize 50)) (claims (pageSize 50))
    (documentPaper (dynamicClasses "if $currentObject/Status = Epistola.DocumentStatus.Done then '' else 'is-open'"))
    (documentStatus (dynamicClasses "if $currentObject/Status = Epistola.DocumentStatus.Done then 'is-good' else if $currentObject/Status = Epistola.DocumentStatus.Waiting then 'is-waiting' else if $currentObject/Status = Epistola.DocumentStatus.Busy then 'is-busy' else if $currentObject/Status = Epistola.DocumentStatus.Failed then 'is-bad' else ''"))))
(stack! 'Policy.Policy_View)
;; With an address, so that the employee comes back here after completing a letter.
(transform! 'Policy.Policy_View (lambda (page) (with page 'url "policy/{Policy/Id}")))

(create-page! 'Policy
  `(page Policy.Policy_New (layout Atlas_Core.PopupLayout) (parameter Policy Policy.Policy) (title "New policy")
     (placeholder Main
       ,(in-grid 'newGrid
         '(data-view newPolicy (parameter-source Policy Policy.Policy)
           (data-view newCustomer (association-source Policy.Policy_Customer Policy.Customer)
             (text-box newName Policy.Customer.FullName "Policyholder")
             (date-picker newBirthDate Policy.Customer.BirthDate "Date of birth")
             (text-box newAddress Policy.Customer.Address "Address")
             (layout-grid newPlace (layout-grid-row
               (layout-grid-column 4 (text-box newPostalCode Policy.Customer.PostalCode "Postal code"))
               (layout-grid-column 8 (text-box newCity Policy.Customer.City "City")))))
           (date-picker newStartDate Policy.Policy.StartDate "Starts on")
           footer
           (action-button createPolicy "Create policy" (microflow-action Policy.ACT_Policy_Save (Policy (page-parameter Policy))) primary)
           (action-button cancelPolicy "Cancel" (cancel-action)))))))
(transform! (widget 'Policy.Policy_New 'createPolicy)
  (lambda (button)
    (let* ((action (property button 'action)) (settings (property action 'microflowSettings)))
      (with button 'action
        (with action 'microflowSettings
          (with-entries settings '((progressBar Blocking) (progressMessage (Texts$Text (translations (Texts$Translation (languageCode "en_US") (text "Making the policy and its welcome letter…"))))))))))))

(create-page! 'Policy
  `(page Policy.Policy_Overview (layout Policy.App) (title "Policies")
     (placeholder Main
       ,(in-grid 'overviewGrid
         '(container overviewHeader
           (container overviewTitle
             (dynamic-text overviewHeading "Policies" h1)
             (dynamic-text overviewIntroduction "Every new policy gets its welcome letter at once. Open a policy to make another one." paragraph))
           (action-button newPolicy "New policy" (microflow-action Policy.ACT_Policy_Create) primary)
           (class "page-header"))
         '(container waitingPanel
           (container waitingTitle (dynamic-text waitingHeading "Letters to complete" h2) (class "panel-title"))
           (list-view waitingLetters (database-source Policy.PolicyDocument "[Status = 'Waiting']" (sort System.FileDocument.createdDate descending))
             (container waitingLine
               (container waitingPaper (class "paper is-open"))
               (container waitingText
                 (dynamic-text waitingName "{1}" Epistola.Document.LetterName paragraph)
                 (dynamic-text waitingPolicy "{1}, policy {2}"
                   (path Policy.PolicyDocument_Policy Policy.Policy Policy.Policy_Customer Policy.Customer Policy.Customer.FullName)
                   (path Policy.PolicyDocument_Policy Policy.Policy Policy.Policy.PolicyNumber) paragraph (class "quiet"))
                 (class "main"))
               (action-button waitingContinue "Continue" (nanoflow-action Epistola.ACT_Document_Continue (Document (list-row waitingLetters))))
               (class "line"))
             (class "lines"))
           (class "panel waiting"))
         '(container policiesPanel (class "policies"))))))
(define policy-grid (add-pluggable-widget! (widget 'Policy.Policy_Overview 'policiesPanel) data-grid-id 'policies))
(set-widget-value! policy-grid "datasource" (database-source 'Policy.Policy "" '(sort Policy.Policy.PolicyNumber descending)))
(add-grid-column! policy-grid 'Policy.Policy.PolicyNumber "Policy")
(define (associated-column! header . path)
  (let ((column (add-widget-object! (widget-value policy-grid "columns"))))
    (set-widget-value! column "header" header)
    (set-widget-value! column "showContentAs" "dynamicText")
    (set-widget-value! column "sortable" "false")
    (set-widget-value! column "dynamicText" "{1}" (cons 'path path))))
(associated-column! "Policyholder" 'Policy.Policy_Customer 'Policy.Customer 'Policy.Customer.FullName)
(associated-column! "City" 'Policy.Policy_Customer 'Policy.Customer 'Policy.Customer.City)
(define (formatted-column! attribute header format)
  (let ((column (add-grid-column! policy-grid attribute header)))
    (set-widget-value! column "showContentAs" "dynamicText")
    (set-widget-value! column "dynamicText" "{1}" format)
    column))
(formatted-column! 'Policy.Policy.StartDate "Start date" '(format Policy.Policy.StartDate "d MMM yyyy"))
(set-widget-value!
  (formatted-column! 'Policy.Policy.TotalPremium "Premium per year (€)" '(format Policy.Policy.TotalPremium (decimal-precision 2) (group-digits #t)))
  "alignment" "right")
(set-widget-value! policy-grid "onClick" (show-page-action 'Policy.Policy_View))
(set-widget-value! policy-grid "pageSize" "12")
(set-widget-value! policy-grid "showPagingButtons" "auto")
(for-each (lambda (option) (set-widget-value! policy-grid option "false")) '("columnsHidable" "columnsDraggable" "columnsResizable"))
(define search (add-pluggable-widget! (widget-value policy-grid "filtersPlaceholder") "com.mendix.widget.web.datagridtextfilter.DatagridTextFilter" 'search))
(set-widget-value! search "attrChoice" "linked")
(set-widget-value! search "placeholder" "Search by policy number or name")
(set-widget-value! search "screenReaderInputCaption" "Search policies")
(set-widget-value! search "adjustable" "false")
(define (search-in! attribute)
  (let ((place (add-widget-object! (widget-value search "attributes"))))
    (set-widget-value! place "attribute" attribute)
    (widget-value place "attribute")))
(search-in! 'Policy.Policy.PolicyNumber)
(transform! (search-in! 'Policy.Customer.FullName)
  (lambda (value)
    (with value 'attributeRef
      '(DomainModels$AttributeRef (attribute Policy.Customer.FullName)
         (entityRef (DomainModels$IndirectEntityRef
           (steps (DomainModels$EntityRefStep (association Policy.Policy_Customer) (destinationEntity Policy.Customer)))))))))

(set-home-page! 'Responsive 'Policy.Policy_Overview)
(set-menu-item-target! 'Responsive "Home" 'Policy.Policy_Overview)
(for-each ; (text document wording element)
  (lambda (row)
    (if (and (eq? (cadr row) 'NavigationDocument) (equal? (cadr (cdr row)) "Home")) (set-translation! (cadr (cddr row)) "en_US" "Policies")))
  (cddr (untranslated-view 'app "nl_NL")))
(add-menu-item! 'Responsive "Letters" 'Epistola.Letter_Overview)
(add-menu-item! 'Responsive "Old templates" 'Policy.Comparison)
