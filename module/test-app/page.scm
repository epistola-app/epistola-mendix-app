;; The home page, to try the module by hand: change a policy, press a button, and the PDF opens in a new tab. The language is
;; that of the user, in the menu at the top right.
(define (button document maker caption generate-step . style)
  (let ((microflow (symbol "ACT_" maker "_" document)))
    (create-microflow! 'Policy
      `(microflow ,microflow (parameter Policy Policy.Policy) (parameter Customer Policy.Customer)
         ,@(numbered
             (list '(commit Customer) '(commit Policy) '(create File Policy.PolicyDocument (commit)) generate-step
                   '(action (Microflows$DownloadFileAction (fileDocumentVariableName "File") (showFileInBrowser #t)))))))
    `(action-button ,(symbol maker document) ,caption
       (microflow-action ,(symbol "Policy." (symbol->string microflow)) (Policy (list-row policyView)) (Customer (list-row customerView)))
       ,@style)))

(define (document-row document title)
  `(layout-grid-row
     (layout-grid-column 4 (dynamic-text ,(symbol "title" document) ,title h4))
     (layout-grid-column 8
       ,(button document "Epistola" "With Epistola" (generate-in "empty" (string-append "Policy." document) "$Policy" "empty" "empty") 'primary)
       ,(button document "Mendix" "With Mendix itself" (generate-with-mendix document)))))

(create-page! 'Policy
  `(page Policy.Home (layout Atlas_Core.Atlas_TopBar) (title "Epistola for Mendix: test app")
     (placeholder Main
       (layout-grid homeGrid
         (layout-grid-row (layout-grid-column 12
           (dynamic-text heading "Epistola for Mendix: test app" h2)
           (dynamic-text introduction "A fictional insurer. Change the policy and press a button: the PDF opens in a new tab, in the language that you choose at the top right." paragraph)
           (data-view policyView (microflow-source Policy.SUB_Policy_Create)
             (text-box policyNumber Policy.Policy.PolicyNumber "Policy number")
             (text-box totalPremium Policy.Policy.TotalPremium "Total premium")
             (data-view customerView (association-source Policy.Policy_Customer Policy.Customer)
               (text-box fullName Policy.Customer.FullName "Policyholder")
               (text-box city Policy.Customer.City "City")
               (layout-grid documentGrid
                 ,(document-row "PolicySchedule" "Policy schedule")
                 ,(document-row "ClaimOverview" "Claim overview")
                 ,(document-row "RenewalLetter" "Renewal letter"))))))))))
(set-home-page! 'Responsive 'Policy.Home)
(set-menu-item-target! 'Responsive "Home" 'Policy.Home)
