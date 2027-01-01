;; A page to compare the module with Mendix by hand: change a policy, press a button, and the PDF opens in a new tab. The language is
;; that of the user, in the menu at the top right.
(define (button document maker caption generate-step . style)
  (let ((microflow (symbol "ACT_" maker "_" document)))
    (create-microflow! 'Policy
      `(microflow ,microflow (parameter Policy Policy.Policy)
         ,@(numbered
             (list customer '(commit Customer) '(commit Policy) '(create File Policy.PolicyDocument (commit)) generate-step
                   '(action (Microflows$DownloadFileAction (fileDocumentVariableName "File") (showFileInBrowser #t)))))))
    `(action-button ,(symbol maker document) ,caption
       (microflow-action ,(symbol "Policy." (symbol->string microflow)) (Policy (list-row policyView)))
       ,@style)))

(define (document-line document title description)
  `(container ,(symbol "line" document)
     (container ,(symbol "paper" document) (class "paper"))
     (container ,(symbol "text" document)
       (dynamic-text ,(symbol "title" document) ,title paragraph)
       (dynamic-text ,(symbol "description" document) ,description paragraph (class "quiet"))
       (class "main"))
     ,(button document "Epistola" "With Epistola" (generate-in "empty" (string-append "Policy." document) "$Policy" "empty" "empty") 'primary)
     ,(button document "Mendix" "With Mendix itself" (generate-with-mendix document))
     (class "line")))

;; The policy with everything in it: remarks with formatting, cover and claims.
(create-microflow! 'Policy
  '(microflow DS_Policy_Example (returns Policy.Policy)
    (1 retrieve Policy (from Policy.Policy) (where "[PolicyNumber = '2027-0042']") (first))
    (2 end "$Policy")))

(create-page! 'Policy
  `(page Policy.Comparison (layout Policy.App) (title "Old templates")
     (placeholder Main
       ,(in-grid 'comparisonGrid
         '(container comparisonHeader
           (container comparisonTitle
             (dynamic-text heading "Old templates" h1)
             (dynamic-text introduction "These documents were made as Document Templates, which Mendix removes in version 12, and then converted for Epistola. Make them both ways and compare. They follow the language that you choose at the top." paragraph))
           (class "page-header"))
         `(data-view policyView (microflow-source Policy.DS_Policy_Example)
           (layout-grid comparisonColumns (layout-grid-row
             (layout-grid-column 7
               (container documentsPanel
                 (container documentsTitle (dynamic-text documentsHeading "Documents" h2) (class "panel-title"))
                 (container documentLines
                   ,(document-line "PolicySchedule" "Policy schedule" "With a table of the cover and a formatted remark")
                   ,(document-line "ClaimOverview" "Claim overview" "A list of claims, with their total")
                   ,(document-line "RenewalLetter" "Renewal letter" "A letter with an address and a logo")
                   (class "line-group"))
                 (class "panel")))
             (layout-grid-column 5
               (container dataPanel
                 (container dataTitle (dynamic-text dataHeading "What they print" h2) (class "panel-title"))
                 (data-view customerView (association-source Policy.Policy_Customer Policy.Customer)
                   (text-box fullName Policy.Customer.FullName "Policyholder")
                   (text-box city Policy.Customer.City "City"))
                 (text-box policyNumber Policy.Policy.PolicyNumber "Policy number")
                 (text-box totalPremium Policy.Policy.TotalPremium "Total premium")
                 (class "panel"))))))))))
(transform! 'Policy.Comparison (lambda (page) (with page 'url "comparison")))
(stack! 'Policy.Comparison)
