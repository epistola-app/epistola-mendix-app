;; Letters: an administrator of the app links a template to the data of the app, and employees choose one. Reads like the flow:
;; the data, the actions in Java, what the administrator sees, what the employee sees, and who may do what.

(define (qualified name) (string->symbol (string-append "Epistola." (symbol->string name))))
(define (document! name text) (set-documentation! (qualified name) text))
(define (stack! page) ; Columns below each other on a phone and a tablet. Without this, they only get narrower.
  (for-each
    (lambda (column) (transform! column (lambda (data) (with (with data 'phoneWeight 12) 'tabletWeight 12))))
    (select page (selector Page (descendant LayoutGridColumn)))))

(add-domain!
 '(domain Epistola
   (entities
    (Letter (attributes (Name String 200) (Description String unlimited) (Key String 200) (Registry String 200) (Namespace String 200) (Catalog String 200)
                        (Template String 200) (Offered Boolean (default "false"))
                        ;; Fields by name, for the one who sets up the letter: without a source, or with one that the app no longer has.
                        (Needed String unlimited) (Optional String unlimited) (Gone String unlimited)))
    (LetterField (attributes (Path String unlimited) (Label String unlimited) (FieldType String 20) (Required Boolean (default "false"))
                             (ByHand Boolean (default "false")) (Position Integer)))
    (Subject (attributes (Entity String 400) (Label String 200)))
    (Source (attributes (Path String unlimited) (Label String unlimited) (Kind String 20) (Available Boolean (default "true"))))
    (TemplateOption (attributes (Registry String 200) (Namespace String 200) (Catalog String 200) (Template String 200)
                                (Name String 200) (Description String unlimited)) (persistable #f))
    (FormCheck (attributes (Place Enumeration Epistola.FormPlace (default "Page")) (Address String unlimited)) (persistable #f))
    (Document (attributes (LetterName String 200) (Status Enumeration Epistola.DocumentStatus (default "Started"))
                          (RequestId String 36) (Problem String unlimited) (CheckedAt DateTime))
              (generalization System.FileDocument)))
   (associations
    (Letter_Subject Epistola.Letter Epistola.Subject)
    (LetterField_Letter Epistola.LetterField Epistola.Letter)
    (LetterField_Source Epistola.LetterField Epistola.Source)
    (Source_Subject Epistola.Source Epistola.Subject))
   (enumerations
    (DocumentStatus Started (Waiting "To be completed") (Busy "Being made") Done Cancelled Failed)
    ;; All but Popup mean that the form opens as a page; the last four although the app asks for a pop-up.
    (FormPlace (Page "On a page of Epistola") (Popup "In a pop-up of the app") (NotAllowed "Epistola does not allow a pop-up") (NotSupported "This Epistola is too old for a pop-up")
               (NoHttps "The app is not on https") (Unknown "Epistola does not answer")))))
(change-association! 'Epistola.LetterField_Letter '(child-delete-behavior delete-me-and-references))
(change-association! 'Epistola.Source_Subject '(child-delete-behavior delete-me-and-references))

;; Microflows name a letter by its key. GenerateDocument takes a name with a dot for that of a Document Template.
(create-regular-expression! 'Epistola 'WithoutDot "[^.]+")
(add-validation-rule! 'Epistola.Letter 'Name 'required "Give the letter a name.")
(add-validation-rule! 'Epistola.Letter 'Key 'required "Give the letter a name for microflows.")
(add-validation-rule! 'Epistola.Letter 'Key '(regex Epistola.WithoutDot) "Leave out the dot: names with a dot are for Document Templates.")
(add-validation-rule! 'Epistola.Letter 'Key 'unique "Another letter has this name already, so microflows could not tell them apart.")
(add-validation-rule! 'Epistola.Subject 'Entity 'unique "This subject is there already.")

(document! 'Letter "A template of Epistola, linked to the data of this app.")
(document! 'LetterField "A field that the template asks for. Without a source, the employee fills it in.")
(document! 'Subject "An entity of this app that letters can be about. The module finds them: an entity that a specialization of Document refers to.")
(document! 'Source "An attribute or a list that a letter about a subject can show. Found in the domain model, not made by hand.")
(document! 'FormCheck "Where employees complete a letter that they start at this address of the app.")
(document! 'Document "A document made with Epistola. Give it a specialization in your own module, with an association to what the documents are about and with access rules of its own.")

;; Java, because this is about the model of the app itself, or about Epistola.
(define (action! name parameters returns text . more)
  (create-java-action! 'Epistola `(java-action ,name ,@(if (pair? more) (car more) '()) (parameters ,@parameters) (returns ,returns)
                                   ,@(if (pair? more) (cdr more) '())))
  (document! name text))

(action! 'RefreshSubjects '() 'Void "Brings the subjects and their sources up to date with the domain model of the app.")
(action! 'GetTemplates '() '(List Epistola.TemplateOption) "All templates in Epistola that the API key may use.")
(action! 'CreateLetter '((Option (Object Epistola.TemplateOption))) '(Object Epistola.Letter) "A letter with a template, which an administrator can then link to the app.")
(action! 'RefreshLetter '((Letter (Object Epistola.Letter))) 'Void
 "Brings the fields of a letter up to date with its template, and links those with the same name as something in the app. Links that were made by hand stay.")
(action! 'GetSources '((Field (Object Epistola.LetterField))) '(List Epistola.Source) "What can fill a field: the right type, and for an item of a list, something of that list.")
(action! 'GetLetters '((Document (Object Epistola.Document))) '(List Epistola.Letter) "The letters that employees may choose for what the document belongs to.")
(action! 'StartDocument '((Letter (Object Epistola.Letter)) (Document (Object Epistola.Document)) (ReturnTo String)) 'String
 "Sends what the app knows to Epistola, and gives the address of the form where the employee completes the document.")
(action! 'ContinueDocument '((Document (Object Epistola.Document))) 'String "A fresh address of the form of a document that still waits for its employee.")
(action! 'CheckForm '((Page String)) '(Object Epistola.FormCheck)
 "Whether the form of a letter opens in a pop-up on this page of the app, as the constant FormInPopup asks; and if not, what is missing.")
(action! 'UpdateDocuments '((Documents (List (type-parameter Entity)))) '(List (type-parameter Entity))
 "Asks Epistola how far these documents are and stores the PDFs that are ready, waiting a few seconds for what is being made. Gives the documents as they are then. Use it in the microflow that lists the documents of an object."
 '((type-parameters Entity)) '(toolbox "Update documents from Epistola" "Epistola"))

(create-javascript-action! 'Epistola '(javascript-action CurrentAddress (returns String) (platform web)))
(document! 'CurrentAddress "The address of the page that the user is on, to come back to.")
(create-javascript-action! 'Epistola '(javascript-action OpenAddress (parameters (Address String)) (returns Void) (platform web)))
(document! 'OpenAddress "Leaves the app for another address, in the same tab.")
(create-javascript-action! 'Epistola '(javascript-action ShowForm (parameters (Address String) (Title String)) (returns String) (platform web)))
(document! 'ShowForm "Shows the form of a letter in a pop-up, and waits until the employee is done with it. Gives 'submitted', 'cancelled', 'expired' or 'session-ended' as Epistola says it; 'left' when the employee closed the pop-up; or why the letter should open as a page: 'page', 'blocked' or 'silent'.")

;; The administrator: a list of letters, and per letter where its fields get their data.
(define (flow! . definition) (create-microflow! 'Epistola definition))

(flow! 'microflow 'DS_Letter_All '(returns (list Epistola.Letter))
  '(1 java-action Epistola.RefreshSubjects)
  '(2 retrieve Letters (from Epistola.Letter) (sort (Epistola.Letter.Name Ascending)))
  '(3 end "$Letters"))
(flow! 'microflow 'DS_TemplateOption_All '(returns (list Epistola.TemplateOption))
  '(1 java-action Epistola.GetTemplates (result Templates) (on-error custom 3))
  '(2 end "$Templates")
  '(3 log error "'Epistola'" "The templates could not be read: {1}" "$latestError/Message")
  '(4 show-message error "The templates could not be read. {1}" "$latestError/Message")
  '(5 end "empty"))
(flow! 'microflow 'DS_LetterField_ByLetter '(parameter Letter Epistola.Letter) '(returns (list Epistola.LetterField))
  '(1 retrieve Fields (from Epistola.LetterField) (where "[Epistola.LetterField_Letter = $Letter]") (sort (Epistola.LetterField.Position Ascending)))
  '(2 end "$Fields"))
(flow! 'microflow 'DS_Source_ByField '(parameter Field Epistola.LetterField) '(returns (list Epistola.Source))
  '(1 java-action Epistola.GetSources (Field "$Field") (result Sources))
  '(2 end "$Sources"))

(flow! 'microflow 'SUB_Letter_Refresh '(parameter Letter Epistola.Letter)
  ;; Without rolling back: what the administrator just chose, stays.
  '(1 java-action Epistola.RefreshLetter (Letter "$Letter") (on-error custom-without-roll-back 4))
  '(2 commit Letter (refresh))
  '(3 end)
  '(4 log error "'Epistola'" "The fields of {1} could not be read: {2}" "$Letter/Name" "$latestError/Message")
  '(5 show-message error "The fields of this letter could not be read. {1}" "$latestError/Message")
  '(6 end))
(flow! 'microflow 'ACT_LetterField_Save '(parameter Field Epistola.LetterField)
  '(1 change Field (set Epistola.LetterField.ByHand "true") (commit))
  '(2 retrieve Letter (over Field Epistola.LetterField_Letter))
  '(3 call Epistola.SUB_Letter_Refresh (Letter "$Letter")))
(flow! 'microflow 'ACT_Letter_Save '(parameter Letter Epistola.Letter)
  '(1 commit Letter)
  '(2 call Epistola.SUB_Letter_Refresh (Letter "$Letter")) ; It may be about something else now.
  '(3 close-page))
(flow! 'microflow 'ACT_Letter_Offer '(parameter Letter Epistola.Letter)
  '(1 decision "$Letter/Epistola.Letter_Subject != empty" (true 2) (false 4) (caption "About something?"))
  '(2 change Letter (set Epistola.Letter.Offered "true") (commit) (refresh))
  '(3 end)
  '(4 show-message warning "First choose what this letter is about. Without that, nobody would find it.")
  '(5 end))
(flow! 'microflow 'ACT_Letter_Withdraw '(parameter Letter Epistola.Letter)
  '(1 change Letter (set Epistola.Letter.Offered "false") (commit) (refresh)))

(define (in-grid name . widgets) `(layout-grid ,name (layout-grid-row (layout-grid-column 12 ,@widgets))))

(define (words text) `(Texts$Text (translations (Texts$Translation (languageCode "en_US") (text ,text)))))
(define (ask-first! button question proceed)
  (transform! button
    (lambda (widget)
      (let* ((action (property widget 'action)) (settings (property action 'microflowSettings)))
        (with widget 'action
          (with action 'microflowSettings
            (with settings 'confirmationInfo
              `(Pages$ConfirmationInfo (question ,(words question)) (proceedButtonCaption ,(words proceed)) (cancelButtonCaption ,(words "Cancel"))))))))))

;; What an administrator should know at a glance.
(create-snippet! 'Epistola
  '(snippet Epistola.Letter_Summary (parameter Letter Epistola.Letter)
    (data-view summaryView (parameter-source Letter Epistola.Letter)
      (container summary
        (dynamic-text summaryGone "Check this letter: the app no longer has the data for {1}." Epistola.Letter.Gone (class "text-danger"))
        (dynamic-text summarySubject "Choose what this letter is about.")
        (dynamic-text summaryComplete "The app fills in all that is required.")
        (dynamic-text summaryNeeded "The employee fills in: {1}." Epistola.Letter.Needed)
        (dynamic-text summaryOptional "Optional: {1}." Epistola.Letter.Optional)
        (class "epistola-quiet epistola-sentences")))))
(for-each (lambda (entry) (set-widget! (widget 'Epistola.Letter_Summary (car entry)) (list 'visible (cadr entry))))
  '((summaryGone "$currentObject/Gone != empty")
    (summarySubject "$currentObject/Epistola.Letter_Subject = empty")
    (summaryComplete "$currentObject/Epistola.Letter_Subject != empty and $currentObject/Needed = empty")
    (summaryNeeded "$currentObject/Needed != empty")
    (summaryOptional "$currentObject/Optional != empty")))

;; Every choice on this page is saved at once; only what has a Save button waits for it.
(create-page! 'Epistola
  `(page Epistola.Letter_Edit (layout Atlas_Core.Atlas_TopBar) (parameter Letter Epistola.Letter) (title "Letter")
     (placeholder Main
       ,(in-grid 'letterGrid
         '(action-button backToLetters "Letters" (show-page-action Epistola.Letter_Overview) (class "epistola-back"))
         '(data-view letterView (parameter-source Letter Epistola.Letter)
           (container letterHeader
             (container letterTitle
               (container letterNameAndStatus
                 (dynamic-text letterHeading "{1}" Epistola.Letter.Name h1)
                 (dynamic-text letterOffered "Employees can choose it" (class "epistola-status is-good"))
                 (dynamic-text letterNotOffered "Not offered yet" (class "epistola-status"))
                 (class "epistola-title"))
               (snippet-call letterSummary Epistola.Letter_Summary (Letter (page-parameter Letter))))
             (container letterActions
               (action-button offerLetter "Offer to employees" (microflow-action Epistola.ACT_Letter_Offer (Letter (page-parameter Letter))) primary)
               (action-button withdrawLetter "Stop offering" (microflow-action Epistola.ACT_Letter_Withdraw (Letter (page-parameter Letter))))
               (class "epistola-actions"))
             (class "epistola-header"))
           (layout-grid letterColumns (layout-grid-row
             (layout-grid-column 8
               (container fieldsPanel
                 (dynamic-text fieldsHeading "Where the letter gets its data" h3)
                 (dynamic-text fieldsIntroduction "On the left what the template asks for, on the right what this app fills in. Your choices are saved at once. The letter cannot do without what is marked *." paragraph (class "epistola-quiet"))
                 (list-view letterFields (microflow-source Epistola.DS_LetterField_ByLetter (Letter (page-parameter Letter)))
                   (combo-box fieldSource Epistola.LetterField_Source Epistola.Source.Label) (class "epistola-fields"))
                 (class "epistola-panel")))
             (layout-grid-column 4
               (container detailsPanel
                 (dynamic-text detailsHeading "About this letter" h3)
                 (container details
                   (dynamic-text subjectLabel "Is about" paragraph (class "epistola-quiet"))
                   (data-view letterSubjectView (association-source Epistola.Letter_Subject Epistola.Subject)
                     (dynamic-text subjectName "{1}" Epistola.Subject.Label paragraph))
                   (dynamic-text keyLabel "Name in microflows" paragraph (class "epistola-quiet"))
                   (dynamic-text keyText "{1}" Epistola.Letter.Key paragraph)
                   (dynamic-text templateLabel "Template in Epistola" paragraph (class "epistola-quiet"))
                   (dynamic-text templateText "{1} / {2}" Epistola.Letter.Catalog Epistola.Letter.Template paragraph)
                   (class "epistola-facts"))
                 (action-button changeDetails "Change" (show-page-action Epistola.Letter_Details (Letter (page-parameter Letter))))
                 (class "epistola-panel"))))))))))
(set-widget! (widget 'Epistola.Letter_Edit 'letterSubjectView) (list 'noEntityMessage (words "Nothing yet")))
(set-widget! (widget 'Epistola.Letter_Edit 'letterOffered) '(visible-when Epistola.Letter.Offered true))
(set-widget! (widget 'Epistola.Letter_Edit 'letterNotOffered) '(visible-when Epistola.Letter.Offered false))
(set-widget! (widget 'Epistola.Letter_Edit 'offerLetter) '(visible-when Epistola.Letter.Offered false))
(set-widget! (widget 'Epistola.Letter_Edit 'withdrawLetter) '(visible-when Epistola.Letter.Offered true))
(stack! 'Epistola.Letter_Edit)
(define source-choice (widget 'Epistola.Letter_Edit 'fieldSource))
(set-widget! (widget 'Epistola.Letter_Edit 'letterFields) '(editable #t) '(pageSize 500))
(set-widget! source-choice (list 'label "{1}" 'Epistola.LetterField.Label)
  '(dynamicClasses "if $currentObject/Required then 'epistola-required' else ''"))
(set-widget-value! source-choice "optionsSourceAssociationDataSource" (microflow-source 'Epistola.DS_Source_ByField '(Field (list-row letterFields))))
(set-widget-value! source-choice "emptyOptionText" "Filled in by the employee")
(set-widget-value! source-choice "onChangeEvent" (microflow-action 'Epistola.ACT_LetterField_Save '(Field (list-row letterFields))))

(create-page! 'Epistola
  `(page Epistola.Letter_Details (layout Atlas_Core.PopupLayout) (parameter Letter Epistola.Letter) (title "About this letter")
     (placeholder Main
       ,(in-grid 'detailsGrid
         '(data-view detailsView (parameter-source Letter Epistola.Letter)
           (text-box letterName Epistola.Letter.Name "Name")
           (text-area letterDescription Epistola.Letter.Description "When to use it")
           (combo-box letterSubject Epistola.Letter_Subject Epistola.Subject.Label (label "Is about"))
           (text-box letterKey Epistola.Letter.Key "Name in microflows")
           footer
           (action-button saveLetter "Save" (microflow-action Epistola.ACT_Letter_Save (Letter (page-parameter Letter))) primary)
           (action-button cancelLetter "Cancel" (cancel-action)))))))

(flow! 'microflow 'ACT_Letter_Create '(parameter Template Epistola.TemplateOption)
  '(1 java-action Epistola.CreateLetter (Option "$Template") (result Letter))
  '(2 call Epistola.SUB_Letter_Refresh (Letter "$Letter"))
  '(3 close-page)
  '(4 show-page Epistola.Letter_Edit (Letter "$Letter"))
  '(5 decision "$Letter/Epistola.Letter_Subject = empty" (true 6) (false 7) (caption "About what?"))
  '(6 show-page Epistola.Letter_Details (Letter "$Letter") (goto 7))
  '(7 end))

(create-page! 'Epistola
  `(page Epistola.TemplateOption_Select (layout Atlas_Core.PopupLayout) (title "Add a letter")
     (placeholder Main
       ,(in-grid 'templateGrid
         '(dynamic-text templateIntroduction "Choose a template that somebody designed in Epistola." paragraph (class "epistola-quiet"))
         '(list-view templates (microflow-source Epistola.DS_TemplateOption_All)
           (container templateRow
             (container templateText
               (dynamic-text templateName "{1}" Epistola.TemplateOption.Name h4)
               (dynamic-text templateDescription "{1}" Epistola.TemplateOption.Description paragraph (class "epistola-quiet")))
             (action-button chooseTemplate "Choose" (microflow-action Epistola.ACT_Letter_Create (Template (list-row templates))))
             (class "epistola-row"))
           (class "epistola-list"))
         '(dynamic-text noTemplates "Epistola has no templates that this app may use." paragraph (class "epistola-empty"))))))
(set-widget! (widget 'Epistola.TemplateOption_Select 'templates) '(pageSize 500))
(set-widget! (widget 'Epistola.TemplateOption_Select 'templateDescription) '(visible "$currentObject/Description != empty"))

;; Where the form opens. The app builder asks for a pop-up with a constant, and the administrator sees what that still needs.
(flow! 'microflow 'SUB_Form_Check '(parameter Page String) '(returns Epistola.FormCheck)
  '(1 java-action Epistola.CheckForm (Page "$Page") (result Check))
  '(2 end "$Check"))
(flow! 'nanoflow 'DS_FormCheck '(returns Epistola.FormCheck)
  '(1 javascript-action Epistola.CurrentAddress (result Here))
  '(2 call Epistola.SUB_Form_Check (Page "$Here") (result Check))
  '(3 end "$Check"))

;; The template may have a new version, with other fields.
(flow! 'microflow 'ACT_Letter_Edit '(parameter Letter Epistola.Letter)
  '(1 call Epistola.SUB_Letter_Refresh (Letter "$Letter"))
  '(2 show-page Epistola.Letter_Edit (Letter "$Letter")))
(flow! 'microflow 'ACT_Letter_Delete '(parameter Letter Epistola.Letter)
  '(1 delete Letter (refresh)))
(create-page! 'Epistola
  `(page Epistola.Letter_Overview (layout Atlas_Core.Atlas_TopBar) (title "Letters")
     (placeholder Main
       ,(in-grid 'overviewGrid
         '(container overviewHeader
           (container overviewTitle
             (dynamic-text overviewHeading "Letters" h1)
             (dynamic-text overviewIntroduction "Choose a template that somebody designed in Epistola, and say where it gets its data. Employees can then use it at once." paragraph (class "epistola-quiet")))
           (container overviewActions
             (action-button addLetter "Add a letter" (show-page-action Epistola.TemplateOption_Select) primary)
             (class "epistola-actions"))
           (class "epistola-header"))
         '(data-view formCheck (nanoflow-source Epistola.DS_FormCheck)
           (container formNotice
             (dynamic-text formNoticeHeading "Letters do not open in a pop-up yet" h4)
             (dynamic-text formNotAllowed "Epistola does not allow it for this app. In Epistola, add {1} to the form embedding addresses of the application that the API key belongs to. Epistola itself needs a public address with https." Epistola.FormCheck.Address paragraph)
             (dynamic-text formNotSupported "This version of Epistola cannot do that. Update Epistola." paragraph)
             (dynamic-text formNoHttps "This app is on {1}. Browsers only allow it when the app has an address with https." Epistola.FormCheck.Address paragraph)
             (dynamic-text formUnknown "Epistola does not answer. The log of this app says why." paragraph)
             (dynamic-text formUntilThen "Until then, employees complete letters on a page of Epistola, and come back here." paragraph (class "epistola-quiet"))
             (class "epistola-notice")))
         '(list-view letters (microflow-source Epistola.DS_Letter_All)
           (container letterRow
             (container letterText
               (container letterTitle
                 (dynamic-text overviewName "{1}" Epistola.Letter.Name h4)
                 (dynamic-text overviewOffered "Employees can choose it" (class "epistola-status is-good"))
                 (dynamic-text overviewNotOffered "Not offered" (class "epistola-status"))
                 (class "epistola-title"))
               (snippet-call overviewSummary Epistola.Letter_Summary (Letter (list-row letters))))
             (container letterActions
               (action-button editLetter "Edit" (microflow-action Epistola.ACT_Letter_Edit (Letter (list-row letters))))
               (action-button deleteLetter "Delete" (microflow-action Epistola.ACT_Letter_Delete (Letter (list-row letters))))
               (class "epistola-actions"))
             (class "epistola-row"))
           (class "epistola-list"))
         '(dynamic-text noLetters "No letters yet. Add the first one." paragraph (class "epistola-empty"))))))
(set-widget! (widget 'Epistola.Letter_Overview 'letters) '(pageSize 500))
(set-widget! (widget 'Epistola.Letter_Overview 'formNotice)
  '(visible "$currentObject/Place != Epistola.FormPlace.Page and $currentObject/Place != Epistola.FormPlace.Popup"))
(for-each (lambda (entry) (set-widget! (widget 'Epistola.Letter_Overview (car entry)) (list 'visible-when 'Epistola.FormCheck.Place (cadr entry))))
  '((formNotAllowed NotAllowed) (formNotSupported NotSupported) (formNoHttps NoHttps) (formUnknown Unknown)))
(set-widget! (widget 'Epistola.Letter_Overview 'overviewOffered) '(visible-when Epistola.Letter.Offered true))
(set-widget! (widget 'Epistola.Letter_Overview 'overviewNotOffered) '(visible-when Epistola.Letter.Offered false))
(ask-first! (widget 'Epistola.Letter_Overview 'deleteLetter) "Delete this letter? Documents that were made with it stay." "Delete")

;; The employee: choose a letter, complete it in Epistola, and come back to the same page.
(flow! 'microflow 'DS_Letter_ByDocument '(parameter Document Epistola.Document) '(returns (list Epistola.Letter))
  '(1 java-action Epistola.GetLetters (Document "$Document") (result Letters))
  '(2 end "$Letters"))
(flow! 'microflow 'SUB_Document_Start '(parameter Letter Epistola.Letter) '(parameter Document Epistola.Document) '(parameter ReturnTo String) '(returns String)
  '(1 java-action Epistola.StartDocument (Letter "$Letter") (Document "$Document") (ReturnTo "$ReturnTo") (result Address) (on-error custom 3))
  '(2 end "$Address")
  '(3 log error "'Epistola'" "{1} could not be started: {2}" "$Letter/Name" "$latestError/Message")
  '(4 show-message error "This letter could not be started. {1}" "$latestError/Message")
  '(5 end "empty"))
(flow! 'microflow 'SUB_Document_Continue '(parameter Document Epistola.Document) '(returns String)
  '(1 java-action Epistola.ContinueDocument (Document "$Document") (result Address) (on-error custom 3))
  '(2 end "$Address")
  '(3 log error "'Epistola'" "{1} could not be continued: {2}" "$Document/LetterName" "$latestError/Message")
  '(4 show-message error "This letter could not be opened. {1}" "$latestError/Message")
  '(5 end "empty"))

;; In a pop-up, the employee never leaves the page, so its list has to hear how the letter went.
(flow! 'microflow 'SUB_Document_Refresh '(parameter Document Epistola.Document)
  '(1 retrieve Documents (from Epistola.Document) (where "[id = $Document]"))
  '(2 java-action Epistola.UpdateDocuments (Documents "$Documents") (result Updated))
  '(3 retrieve Fresh (from Epistola.Document) (where "[id = $Document]") (first))
  '(4 commit Fresh (refresh)))
;; A link works once, and the pop-up may have used it. The log gets what only the browser of the employee noticed.
(flow! 'microflow 'SUB_Document_Page '(parameter Document Epistola.Document) '(parameter Reason String) '(returns String)
  '(1 decision "$Reason = 'page'" (true 3) (false 2) (caption "By choice?"))
  '(2 log warning "'Epistola'" "{1} did not open in a pop-up ({2}), and opens as a page. Blocked: the content security policy of this app has to allow Epistola in frame-src. Silent: the browser of the employee could not reach Epistola, or refused its form." "$Document/LetterName" "$Reason")
  '(3 merge)
  '(4 call Epistola.SUB_Document_Continue (Document "$Document") (result Address))
  '(5 end "$Address"))
(flow! 'nanoflow 'SUB_Document_Popup '(parameter Document Epistola.Document) '(parameter Address String) '(parameter Title String)
  '(1 javascript-action Epistola.ShowForm (Address "$Address") (Title "$Title") (result Outcome))
  '(2 decision "$Outcome = 'page' or $Outcome = 'blocked' or $Outcome = 'silent'" (true 3) (false 6) (caption "As a page?"))
  '(3 call Epistola.SUB_Document_Page (Document "$Document") (Reason "$Outcome") (result Fresh))
  '(4 decision "$Fresh != empty and $Fresh != ''" (true 5) (false 6) (caption "Still waiting?"))
  '(5 javascript-action Epistola.OpenAddress (Address "$Fresh") (goto 7))
  '(6 merge)
  '(8 call Epistola.SUB_Document_Refresh (Document "$Document") (goto 7))
  '(7 end))
(flow! 'nanoflow 'ACT_Document_Start '(parameter Letter Epistola.Letter) '(parameter Document Epistola.Document)
  '(1 javascript-action Epistola.CurrentAddress (result Here))
  '(2 call Epistola.SUB_Form_Check (Page "$Here") (result Check))
  '(3 call Epistola.SUB_Document_Start (Letter "$Letter") (Document "$Document") (ReturnTo "$Here") (result Address))
  '(4 decision "$Address != empty and $Address != ''" (true 5) (false 9) (caption "Started?"))
  '(5 decision "$Check/Place = Epistola.FormPlace.Popup" (true 7) (false 6) (caption "In a pop-up?"))
  '(6 javascript-action Epistola.OpenAddress (Address "$Address") (goto 9))
  '(7 close-page)
  '(8 call Epistola.SUB_Document_Popup (Document "$Document") (Address "$Address") (Title "$Letter/Name") (goto 9))
  '(9 end))
(flow! 'nanoflow 'ACT_Document_Continue '(parameter Document Epistola.Document)
  '(1 javascript-action Epistola.CurrentAddress (result Here))
  '(2 call Epistola.SUB_Form_Check (Page "$Here") (result Check))
  '(3 call Epistola.SUB_Document_Continue (Document "$Document") (result Address))
  '(4 decision "$Address != empty and $Address != ''" (true 5) (false 8) (caption "Still waiting?"))
  '(5 decision "$Check/Place = Epistola.FormPlace.Popup" (true 7) (false 6) (caption "In a pop-up?"))
  '(6 javascript-action Epistola.OpenAddress (Address "$Address") (goto 8))
  '(7 call Epistola.SUB_Document_Popup (Document "$Document") (Address "$Address") (Title "$Document/LetterName") (goto 8))
  '(8 end))
(document! 'ACT_Document_Continue "Opens the form again of a letter that was not completed. Put it behind a button in your list of documents.")

(create-page! 'Epistola
  `(page Epistola.Document_New (layout Atlas_Core.PopupLayout) (parameter Document Epistola.Document) (title "New letter")
     (placeholder Main
       ,(in-grid 'choiceGrid
         '(dynamic-text choiceIntroduction "Choose a letter. You can complete and check it before it is made." paragraph (class "epistola-quiet"))
         '(list-view choices (microflow-source Epistola.DS_Letter_ByDocument (Document (page-parameter Document)))
           (action-button chooseLetter "Choose"
             (nanoflow-action Epistola.ACT_Document_Start (Letter (list-row choices)) (Document (page-parameter Document))))
           (dynamic-text choiceDescription "{1}" Epistola.Letter.Description paragraph (class "epistola-quiet"))
           (class "epistola-list epistola-choices"))
         '(dynamic-text noChoices "No letters to choose yet. An administrator of this app adds them." paragraph (class "epistola-empty"))))))
(set-widget! (widget 'Epistola.Document_New 'choices) '(pageSize 500))
(set-widget! (widget 'Epistola.Document_New 'chooseLetter) '(caption "{1}" Epistola.Letter.Name))
(set-widget! (widget 'Epistola.Document_New 'choiceDescription) '(visible "$currentObject/Description != empty"))
(transform! (widget 'Epistola.Document_New 'chooseLetter) ; Epistola takes a second; and a second click must do nothing.
  (lambda (button)
    (with button 'action
      (with-entries (property button 'action) `((progressBar Blocking) (progressMessage ,(words "Opening the letter…")) (disabledDuringExecution #t))))))

;; For who closed the tab, and for who did not come back to the page.
(flow! 'microflow 'SCE_Document_Update
  '(1 retrieve Documents (from Epistola.Document) (where "[Status = 'Waiting' or Status = 'Busy']") (range "0" "200") (sort (Epistola.Document.CheckedAt Ascending)))
  '(2 java-action Epistola.UpdateDocuments (Documents "$Documents") (result Updated)))
(create-scheduled-event! 'Epistola 'CollectDocuments 'Epistola.SCE_Document_Update (minutes-schedule 1) 'enabled)

;; Who may do what. A document itself gets its rules in the app, on its specialization.
(add-module-role! 'Epistola.Administrator "Links templates of Epistola to the data of the app.")
(add-module-role! 'Epistola.User "Makes letters with them.")
(grant! 'Epistola.Letter 'Epistola.Administrator 'read-only
  '(members (Name read-write) (Description read-write) (Key read-write) (Letter_Subject read-write)))
(grant! 'Epistola.LetterField 'Epistola.Administrator 'read-only '(members (LetterField_Source read-write)))
(grant! 'Epistola.Subject 'Epistola.Administrator 'read-only)
(grant! 'Epistola.Source 'Epistola.Administrator 'read-only)
(grant! 'Epistola.TemplateOption 'Epistola.Administrator 'read-only)
(grant! 'Epistola.FormCheck 'Epistola.Administrator 'read-only)
(grant! 'Epistola.FormCheck 'Epistola.User 'read-only)
(grant! 'Epistola.Letter 'Epistola.User 'none '(members (Name read-only) (Description read-only)) '(xpath "[Offered = true()]"))
(for-each (lambda (name) (allow! (qualified name) 'Epistola.Administrator))
  '(Letter_Overview Letter_Edit Letter_Details TemplateOption_Select DS_Letter_All DS_TemplateOption_All DS_LetterField_ByLetter DS_Source_ByField
    DS_FormCheck SUB_Form_Check ACT_LetterField_Save ACT_Letter_Save ACT_Letter_Offer ACT_Letter_Withdraw ACT_Letter_Create ACT_Letter_Edit ACT_Letter_Delete))
(for-each (lambda (name) (allow! (qualified name) 'Epistola.User))
  '(Document_New DS_Letter_ByDocument SUB_Document_Start SUB_Document_Continue SUB_Document_Refresh SUB_Document_Page SUB_Document_Popup SUB_Form_Check ACT_Document_Start ACT_Document_Continue))
(layout-domain-model! 'Epistola)
