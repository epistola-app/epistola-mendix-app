;; The fictional insurer makes letters about a policy: one by itself, for every new policy, and those that an employee chooses.

(create-microflow! 'Policy
  '(microflow ACT_Policy_Create
    (1 retrieve Policies (from Policy.Policy))
    (2 aggregate Number Count Policies)
    (3 call Policy.SUB_Policy_Create (result Policy))
    (4 change Policy (set Policy.Policy.PolicyNumber "'2027-' + toString(1001 + $Number)") (commit))
    (5 create Welcome Policy.PolicyDocument (set Policy.PolicyDocument_Policy "$Policy"))
    ;; The policy is there, with or without its letter.
    (6 java-action Epistola.GenerateDocument (Document "'welcome-letter'") (InputObject "$Policy") (SecondInputObject "empty")
       (InputList "empty") (Target "$Welcome") (Language "empty") (on-error custom-without-roll-back 8))
    (7 show-page Policy.Policy_View (Policy "$Policy") (goto 11))
    (8 log error "'Policy'" "No welcome letter for {1}: {2}" "$Policy/PolicyNumber" "$latestError/Message")
    (9 show-message warning "The policy is there, but without a welcome letter. {1}" "$latestError/Message")
    (10 show-page Policy.Policy_View (Policy "$Policy"))
    (11 end)))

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

(create-page! 'Policy
  '(page Policy.Policy_View (layout Atlas_Core.Atlas_TopBar) (parameter Policy Policy.Policy) (title "Policy")
     (placeholder Main
       (layout-grid policyGrid (layout-grid-row (layout-grid-column 12
         (data-view policyView (parameter-source Policy Policy.Policy)
           (dynamic-text policyHeading "Policy {1}" Policy.Policy.PolicyNumber h2)
           (data-view customerView (association-source Policy.Policy_Customer Policy.Customer)
             (dynamic-text customerName "{1}, {2}" Policy.Customer.FullName Policy.Customer.City paragraph))
           (dynamic-text lettersHeading "Letters" h3)
           (action-button newLetter "New letter" (microflow-action Policy.ACT_PolicyDocument_Create (Policy (page-parameter Policy))) primary)
           (list-view documents (microflow-source Policy.DS_PolicyDocument_ByPolicy (Policy (page-parameter Policy)))
             (dynamic-text documentName "{1}: {2}" Epistola.Document.LetterName Epistola.Document.Status paragraph)
             (dynamic-text documentProblem "{1}" Epistola.Document.Problem paragraph)
             (action-button openDocument "Open" (microflow-action Policy.ACT_PolicyDocument_Open (Document (list-row documents))))
             (action-button continueDocument "Continue" (nanoflow-action Epistola.ACT_Document_Continue (Document (list-row documents))))))))))))
(set-widget! (widget 'Policy.Policy_View 'documentProblem) '(visible "$currentObject/Problem != empty"))
(set-widget! (widget 'Policy.Policy_View 'openDocument) '(visible-when Epistola.Document.Status Done))
(set-widget! (widget 'Policy.Policy_View 'continueDocument) '(visible-when Epistola.Document.Status Waiting))
;; With an address, so that the employee comes back here after completing a letter.
(transform! 'Policy.Policy_View (lambda (page) (with page 'url "policy/{Policy/Id}")))

(create-page! 'Policy
  '(page Policy.Policy_Overview (layout Atlas_Core.Atlas_TopBar) (title "Policies")
     (placeholder Main
       (layout-grid overviewGrid (layout-grid-row (layout-grid-column 12
         (dynamic-text overviewHeading "Policies" h2)
         (dynamic-text overviewIntroduction "A fictional insurer. A new policy gets its welcome letter at once. Open a policy to make another letter; the administrator chooses which ones there are, under Letters." paragraph)
         (action-button newPolicy "New policy" (microflow-action Policy.ACT_Policy_Create) primary)
         (list-view policies (database-source Policy.Policy "" (sort Policy.Policy.PolicyNumber descending))
           (dynamic-text policyNumber "Policy {1}" Policy.Policy.PolicyNumber paragraph)
           (action-button openPolicy "Open" (show-page-action Policy.Policy_View (Policy (list-row policies)))))))))))

(set-home-page! 'Responsive 'Policy.Policy_Overview)
(set-menu-item-target! 'Responsive "Home" 'Policy.Policy_Overview)
(add-menu-item! 'Responsive "Letters" 'Epistola.Letter_Overview)
(add-menu-item! 'Responsive "Compare with Mendix" 'Policy.Comparison)

;; The welcome letter is part of the app, so the app sets it up. The other one is up to whoever tries the app.
(create-microflow! 'Policy
  '(microflow SUB_WelcomeLetter_Create
    (1 java-action Epistola.RefreshSubjects)
    (2 retrieve Subject (from Epistola.Subject) (where "[Entity = 'Policy.Policy']") (first))
    (3 create Letter Epistola.Letter (set Epistola.Letter.Name "'Welcome letter'") (set Epistola.Letter.Key "'welcome-letter'")
       (set Epistola.Letter.Registry "@Epistola.Registry") (set Epistola.Letter.Namespace "@Epistola.Namespace")
       (set Epistola.Letter.Catalog "'insurer-letters'") (set Epistola.Letter.Template "'welcome-letter'")
       (set Epistola.Letter_Subject "$Subject") (commit))
    (4 java-action Epistola.RefreshLetter (Letter "$Letter"))
    (5 commit Letter)))
(create-microflow! 'Policy
  '(microflow ASU_Insurer (returns Boolean)
    (1 java-action Policy.StartTestEndpoint (result Started))
    (2 call Policy.SUB_WelcomeLetter_Create (on-error custom-without-roll-back 4))
    (3 end "$Started")
    (4 log error "'Policy'" "The welcome letter could not be set up: {1}" "$latestError/Message")
    (5 end "$Started")))
(set-setting! 'afterStartupMicroflow 'Policy.ASU_Insurer)

;; An administrator who sets up letters, and an employee who makes them. Fictional users of an app on your own computer.
(add-module-role! 'Policy.User "Works with policies.")
(for-each (lambda (entity) (grant! entity 'Policy.User 'read-write 'create)) '(Policy.Customer Policy.BusinessCustomer Policy.Policy))
(for-each (lambda (entity) (grant! entity 'Policy.User 'read-only)) '(Policy.Coverage Policy.Claim Policy.PolicyDocument))
(for-each (lambda (name) (allow! name 'Policy.User))
  '(Policy.Policy_Overview Policy.Policy_View Policy.Comparison Policy.ACT_Policy_Create Policy.ACT_PolicyDocument_Create
    Policy.DS_PolicyDocument_ByPolicy Policy.ACT_PolicyDocument_Open Policy.SUB_Policy_Create
    Policy.ACT_Epistola_PolicySchedule Policy.ACT_Epistola_ClaimOverview Policy.ACT_Epistola_RenewalLetter
    Policy.ACT_Mendix_PolicySchedule Policy.ACT_Mendix_ClaimOverview Policy.ACT_Mendix_RenewalLetter))
(add-module-roles! 'Administrator '(Epistola.Administrator Epistola.User Policy.User))
(add-module-roles! 'User '(Epistola.User Policy.User))
(set-security-level! 'production)
(set-demo-users! #t)
(for-each remove-demo-user! '(demo_administrator demo_user)) ; Of the empty app, with passwords that nobody knows.
(add-demo-user! 'demo_administrator "Local-dev-admin-1" 'Administration.Account 'Administrator)
(add-demo-user! 'demo_employee "Local-dev-user-1" 'Administration.Account 'User)
