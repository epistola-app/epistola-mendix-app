;; The fictional insurer makes letters about a policy: one by itself, for every new policy, and those that an employee chooses.

;; Filled in already, so that a demo takes one click. Type your own name, and the letter has it.
(create-microflow! 'Policy
  '(microflow ACT_Policy_Create
    (1 create Customer Policy.Customer
       (set Policy.Customer.FullName "'Sanne de Vries'") (set Policy.Customer.BirthDate "parseDateTimeUTC('1984-05-01', 'yyyy-MM-dd')")
       (set Policy.Customer.Address "'Voorbeeldstraat 12'") (set Policy.Customer.PostalCode "'3511 AB'") (set Policy.Customer.City "'Utrecht'"))
    (2 create Policy Policy.Policy
       (set Policy.Policy.StartDate "trimToDays([%CurrentDateTime%])") (set Policy.Policy.TotalPremium "0")
       (set Policy.Policy.Frequency "Policy.Frequency.Yearly") (set Policy.Policy.AutoRenew "true") (set Policy.Policy_Customer "$Customer"))
    (3 show-page Policy.Policy_New (Policy "$Policy"))))
(create-microflow! 'Policy
  `(microflow VAL_Policy_Save (parameter Policy Policy.Policy) (parameter Customer Policy.Customer) (returns Boolean)
    (1 create-variable IsValid Boolean "true")
    (2 decision "trim($Customer/FullName) != ''" (true 5) (false 3) (caption "Name given?"))
    (3 feedback Customer Policy.Customer.FullName "Enter a name.")
    (4 change-variable IsValid "false")
    (5 merge)
    (6 decision "$Policy/StartDate != empty" (true 9) (false 7) (caption "Start date given?"))
    (7 feedback Policy Policy.Policy.StartDate "Enter the day on which the policy starts.")
    (8 change-variable IsValid "false")
    (9 merge)
    (10 end "$IsValid")))
(create-microflow! 'Policy
  `(microflow ACT_Policy_Save (parameter Policy Policy.Policy)
    (1 retrieve Customer (over Policy Policy.Policy_Customer))
    (2 call Policy.VAL_Policy_Save (Policy "$Policy") (Customer "$Customer") (result IsValid))
    (3 decision "$IsValid" (true 4) (false 18) (caption "Valid?"))
    (4 commit Customer)
    (5 retrieve Policies (from Policy.Policy))
    (6 aggregate Number Count Policies)
    (7 change Policy (set Policy.Policy.PolicyNumber "'2027-' + toString(1001 + $Number)") (commit))
    (8 ,@(coverage "Buildings" 350000 "244.30" 1))
    (9 ,@(coverage "Contents" 65000 "118.40" 2))
    (10 ,@(coverage "Liability" 1250000 "46.20" 3))
    (11 create Welcome Policy.PolicyDocument (set Policy.PolicyDocument_Policy "$Policy"))
    ;; The policy is there, with or without its letter.
    (12 java-action Epistola.GenerateDocument (Document "'welcome-letter'") (InputObject "$Policy") (SecondInputObject "empty")
       (InputList "empty") (Target "$Welcome") (Language "empty") (on-error custom-without-roll-back 14))
    (13 merge (goto 16))
    (14 log error "'Policy'" "No welcome letter for {1}: {2}" "$Policy/PolicyNumber" "$latestError/Message")
    (15 show-message warning "The policy is there, but without a welcome letter. {1}" "$latestError/Message" (goto 13))
    (16 close-page)
    (17 show-page Policy.Policy_View (Policy "$Policy"))
    (18 merge)
    (19 end)))

(create-microflow! 'Policy
  '(microflow ACT_PolicyDocument_Create (parameter Policy Policy.Policy)
    (1 create Document Policy.PolicyDocument (set Policy.PolicyDocument_Policy "$Policy"))
    (2 show-page Epistola.Document_New (Document "$Document"))))
(create-microflow! 'Policy
  '(microflow DS_PolicyDocument_ByPolicy (parameter Policy Policy.Policy) (returns (list Policy.PolicyDocument))
    (1 retrieve Documents (from Policy.PolicyDocument) (where "[Policy.PolicyDocument_Policy = $Policy]") (sort (System.FileDocument.createdDate Descending)))
    (2 java-action Epistola.UpdateDocuments (Documents "$Documents") (result Updated))
    (3 end "$Updated")))
(create-microflow! 'Policy
  '(microflow ACT_PolicyDocument_Open (parameter Document Policy.PolicyDocument)
    (1 action (Microflows$DownloadFileAction (fileDocumentVariableName "Document") (showFileInBrowser #t)))))

;; Two letters are part of the app, so the app sets them up. The cancellation is up to whoever tries the app.
(create-microflow! 'Policy
  '(microflow SUB_Letter_Create (parameter Name String) (parameter Description String) (parameter Template String) (parameter Offered Boolean)
    (1 java-action Epistola.RefreshSubjects)
    (2 retrieve Subject (from Epistola.Subject) (where "[Entity = 'Policy.Policy']") (first))
    (3 create Letter Epistola.Letter (set Epistola.Letter.Name "$Name") (set Epistola.Letter.Description "$Description") (set Epistola.Letter.Key "$Template")
       (set Epistola.Letter.Registry "@Epistola.Registry") (set Epistola.Letter.Namespace "@Epistola.Namespace")
       (set Epistola.Letter.Catalog "'insurer-letters'") (set Epistola.Letter.Template "$Template") (set Epistola.Letter.Offered "$Offered")
       (set Epistola.Letter_Subject "$Subject") (commit))
    (4 java-action Epistola.RefreshLetter (Letter "$Letter"))
    (5 commit Letter)))
(create-microflow! 'Policy
  '(microflow SUB_Letter_CreateAll
    (1 call Policy.SUB_Letter_Create (Name "'Welcome letter'") (Description "'Every new policy gets this one by itself'") (Template "'welcome-letter'") (Offered "false"))
    (2 call Policy.SUB_Letter_Create (Name "'Proof of insurance'") (Description "'For a bank or a landlord that wants to see it'") (Template "'proof-of-insurance'") (Offered "true"))))

;; The policies that are there from the start get their letter in the background, so that the app does not wait for them.
(create-task-queue! 'Policy 'WelcomeLetters 5)
(create-microflow! 'Policy
  '(microflow SUB_Policy_Welcome (parameter Policy Policy.Policy)
    (1 create Welcome Policy.PolicyDocument (set Policy.PolicyDocument_Policy "$Policy"))
    (2 java-action Epistola.GenerateDocument (Document "'welcome-letter'") (InputObject "$Policy") (SecondInputObject "empty")
       (InputList "empty") (Target "$Welcome") (Language "empty"))))
(create-microflow! 'Policy
  '(microflow ASU_Insurer (returns Boolean)
    (1 java-action Policy.StartTestEndpoint (result Started))
    (2 call Policy.SUB_Account_NameAll)
    (3 call Policy.SUB_Language_NameAll)
    (4 call Policy.SUB_Demo_Create)
    (5 call Policy.SUB_Letter_CreateAll (on-error custom-without-roll-back 10))
    (6 retrieve Policies (from Policy.Policy))
    (7 loop Policy (in Policies)
       (8 call Policy.SUB_Policy_Welcome (Policy "$Policy") (queue Policy.WelcomeLetters)))
    (9 end "$Started")
    (10 log error "'Policy'" "The letters could not be set up: {1}" "$latestError/Message")
    (11 end "$Started")))
(set-setting! 'afterStartupMicroflow 'Policy.ASU_Insurer)
