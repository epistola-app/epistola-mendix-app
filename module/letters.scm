;; Letters: an administrator of the app links a template to the data of the app, and employees choose one. Reads like the flow:
;; the data, the actions in Java, what the administrator sees, what the employee sees, and who may do what.

(define (qualified name) (string->symbol (string-append "Epistola." (symbol->string name))))
(define (document! name text) (set-documentation! (qualified name) text))

(add-domain!
 '(domain Epistola
   (entities
    (Letter (attributes (Name String 200) (Key String 200) (Registry String 200) (Namespace String 200) (Catalog String 200)
                        (Template String 200) (Offered Boolean (default "false")) (Summary String unlimited)))
    (LetterField (attributes (Path String unlimited) (Label String unlimited) (FieldType String 20) (Required Boolean (default "false"))
                             (ByHand Boolean (default "false")) (Position Integer)))
    (Subject (attributes (Entity String 400) (Label String 200)))
    (Source (attributes (Path String unlimited) (Label String unlimited) (Kind String 20) (Available Boolean (default "true"))))
    (TemplateOption (attributes (Registry String 200) (Namespace String 200) (Catalog String 200) (Template String 200)
                                (Name String 200) (Description String unlimited)) (persistable #f))
    (Document (attributes (LetterName String 200) (Status Enumeration Epistola.DocumentStatus (default "Started"))
                          (RequestId String 36) (Problem String unlimited))
              (generalization System.FileDocument)))
   (associations
    (Letter_Subject Epistola.Letter Epistola.Subject)
    (LetterField_Letter Epistola.LetterField Epistola.Letter)
    (LetterField_Source Epistola.LetterField Epistola.Source)
    (Source_Subject Epistola.Source Epistola.Subject))
   (enumerations
    (DocumentStatus Started (Waiting "To be completed") (Busy "Being made") Done Cancelled Failed))))
(change-association! 'Epistola.LetterField_Letter '(child-delete-behavior delete-me-and-references))
(change-association! 'Epistola.Source_Subject '(child-delete-behavior delete-me-and-references))

(document! 'Letter "A template of Epistola, linked to the data of this app.")
(document! 'LetterField "A field that the template asks for. Without a source, the employee fills it in.")
(document! 'Subject "An entity of this app that letters can be about. The module finds them: an entity that a specialization of Document refers to.")
(document! 'Source "An attribute or a list that a letter about a subject can show. Found in the domain model, not made by hand.")
(document! 'Document "A document made with Epistola. Give it a specialization in your own module, with an association to what the documents are about and with access rules of its own.")

;; Java, because this is about the model of the app itself, or about Epistola.
(define (action! name parameters returns text . more)
  (create-java-action! 'Epistola `(java-action ,name ,@(if (pair? more) (car more) '()) (parameters ,@parameters) (returns ,returns)
                                   ,@(if (pair? more) (cdr more) '())))
  (document! name text))

(action! 'RefreshSubjects '() 'Void "Brings the subjects and their sources up to date with the domain model of the app.")
(action! 'GetTemplates '() '(List Epistola.TemplateOption) "All templates in Epistola that the API key may use.")
(action! 'RefreshLetter '((Letter (Object Epistola.Letter))) 'Void
 "Brings the fields of a letter up to date with its template, and links those with the same name as something in the app. Links that were made by hand stay.")
(action! 'GetSources '((Field (Object Epistola.LetterField))) '(List Epistola.Source) "What can fill a field: the right type, and for an item of a list, something of that list.")
(action! 'GetLetters '((Document (Object Epistola.Document))) '(List Epistola.Letter) "The letters that employees may choose for what the document belongs to.")
(action! 'StartDocument '((Letter (Object Epistola.Letter)) (Document (Object Epistola.Document)) (ReturnTo String)) 'String
 "Sends what the app knows to Epistola, and gives the address of the form where the employee completes the document.")
(action! 'ContinueDocument '((Document (Object Epistola.Document))) 'String "A fresh address of the form of a document that still waits for its employee.")
(action! 'UpdateDocuments '((Documents (List (type-parameter Entity)))) '(List (type-parameter Entity))
 "Asks Epistola how far these documents are and stores the PDFs that are ready, waiting a few seconds for what is being made. Gives the documents as they are then. Use it in the microflow that lists the documents of an object."
 '((type-parameters Entity)) '(toolbox "Update documents from Epistola" "Epistola"))

(create-javascript-action! 'Epistola '(javascript-action CurrentAddress (returns String) (platform web)))
(document! 'CurrentAddress "The address of the page that the user is on, to come back to.")
(create-javascript-action! 'Epistola '(javascript-action OpenAddress (parameters (Address String)) (returns Void) (platform web)))
(document! 'OpenAddress "Leaves the app for another address, in the same tab.")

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

(flow! 'microflow 'ACT_Letter_ChangeSubject '(parameter Letter Epistola.Letter)
  '(1 commit Letter)
  '(2 java-action Epistola.RefreshLetter (Letter "$Letter") (on-error custom 5))
  '(3 commit Letter (refresh))
  '(4 end)
  '(5 log error "'Epistola'" "The fields of {1} could not be read: {2}" "$Letter/Name" "$latestError/Message")
  '(6 show-message error "The fields of this letter could not be read. {1}" "$latestError/Message")
  '(7 end))
(flow! 'microflow 'ACT_LetterField_Save '(parameter Field Epistola.LetterField)
  '(1 change Field (set Epistola.LetterField.ByHand "true") (commit))
  '(2 retrieve Letter (over Field Epistola.LetterField_Letter))
  '(3 call Epistola.ACT_Letter_ChangeSubject (Letter "$Letter")))

(define (in-grid name . widgets) `(layout-grid ,name (layout-grid-row (layout-grid-column 12 ,@widgets))))

(create-page! 'Epistola
  `(page Epistola.Letter_Edit (layout Atlas_Core.Atlas_TopBar) (parameter Letter Epistola.Letter) (title "Letter")
     (placeholder Main
       ,(in-grid 'letterGrid
         '(data-view letterView (parameter-source Letter Epistola.Letter)
           (dynamic-text letterHeading "{1}" Epistola.Letter.Name h2)
           (text-box letterName Epistola.Letter.Name "Name")
           (combo-box letterSubject Epistola.Letter_Subject Epistola.Subject.Label (label "Is about"))
           (check-box letterOffered Epistola.Letter.Offered "Employees can choose this letter")
           (text-box letterKey Epistola.Letter.Key "Name in microflows")
           (dynamic-text fieldsHeading "Where the letter gets its data" h3)
           (dynamic-text fieldsSummary "{1}" Epistola.Letter.Summary paragraph)
           (list-view letterFields (microflow-source Epistola.DS_LetterField_ByLetter (Letter (page-parameter Letter)))
             (combo-box fieldSource Epistola.LetterField_Source Epistola.Source.Label))
           footer
           (action-button saveLetter "Save" (microflow-action Epistola.ACT_Letter_Save (Letter (page-parameter Letter))) primary)
           (action-button cancelLetter "Cancel" (cancel-action)))))))
(flow! 'microflow 'ACT_Letter_Save '(parameter Letter Epistola.Letter)
  '(1 commit Letter (refresh))
  '(2 close-page))
(define source-choice (widget 'Epistola.Letter_Edit 'fieldSource))
(set-widget! (widget 'Epistola.Letter_Edit 'letterFields) '(editable #t) '(pageSize 500))
(set-widget! source-choice (list 'label "{1}" 'Epistola.LetterField.Label))
(set-widget-value! source-choice "optionsSourceAssociationDataSource" (microflow-source 'Epistola.DS_Source_ByField '(Field (list-row letterFields))))
(set-widget-value! source-choice "emptyOptionText" "Filled in by the employee")
(set-widget-value! source-choice "onChangeEvent" (microflow-action 'Epistola.ACT_LetterField_Save '(Field (list-row letterFields))))
(set-widget-value! (widget 'Epistola.Letter_Edit 'letterSubject) "onChangeEvent"
  (microflow-action 'Epistola.ACT_Letter_ChangeSubject '(Letter (page-parameter Letter))))

(flow! 'microflow 'ACT_Letter_Create '(parameter Template Epistola.TemplateOption)
  '(1 retrieve Subjects (from Epistola.Subject))
  '(2 aggregate Count Count Subjects)
  '(3 head OnlySubject Subjects)
  '(4 create Letter Epistola.Letter
      (set Epistola.Letter.Name "$Template/Name") (set Epistola.Letter.Key "$Template/Template")
      (set Epistola.Letter.Registry "$Template/Registry") (set Epistola.Letter.Namespace "$Template/Namespace")
      (set Epistola.Letter.Catalog "$Template/Catalog") (set Epistola.Letter.Template "$Template/Template")
      (set Epistola.Letter_Subject "if $Count = 1 then $OnlySubject else empty") (commit))
  '(5 call Epistola.ACT_Letter_ChangeSubject (Letter "$Letter"))
  '(6 close-page)
  '(7 show-page Epistola.Letter_Edit (Letter "$Letter")))

(create-page! 'Epistola
  `(page Epistola.TemplateOption_Select (layout Atlas_Core.PopupLayout) (title "Add a letter")
     (placeholder Main
       ,(in-grid 'templateGrid
         '(list-view templates (microflow-source Epistola.DS_TemplateOption_All)
           (dynamic-text templateName "{1}" Epistola.TemplateOption.Name h4)
           (dynamic-text templateDescription "{1}" Epistola.TemplateOption.Description paragraph)
           (action-button chooseTemplate "Choose" (microflow-action Epistola.ACT_Letter_Create (Template (list-row templates))) primary))))))
(set-widget! (widget 'Epistola.TemplateOption_Select 'templates) '(pageSize 500))

;; The template may have a new version, with other fields.
(flow! 'microflow 'ACT_Letter_Edit '(parameter Letter Epistola.Letter)
  '(1 call Epistola.ACT_Letter_ChangeSubject (Letter "$Letter"))
  '(2 show-page Epistola.Letter_Edit (Letter "$Letter")))
(flow! 'microflow 'ACT_Letter_Delete '(parameter Letter Epistola.Letter)
  '(1 delete Letter (refresh)))
(create-page! 'Epistola
  `(page Epistola.Letter_Overview (layout Atlas_Core.Atlas_TopBar) (title "Letters")
     (placeholder Main
       ,(in-grid 'overviewGrid
         '(dynamic-text overviewHeading "Letters" h2)
         '(dynamic-text overviewIntroduction "Choose a template that somebody designed in Epistola, and say where it gets its data. Employees can then use it at once." paragraph)
         '(action-button addLetter "Add a letter" (show-page-action Epistola.TemplateOption_Select) primary)
         '(list-view letters (microflow-source Epistola.DS_Letter_All)
           (dynamic-text overviewName "{1}" Epistola.Letter.Name h4)
           (dynamic-text overviewSummary "{1}" Epistola.Letter.Summary paragraph)
           (action-button editLetter "Edit" (microflow-action Epistola.ACT_Letter_Edit (Letter (list-row letters))))
           (action-button deleteLetter "Delete" (microflow-action Epistola.ACT_Letter_Delete (Letter (list-row letters))) danger))))))
(set-widget! (widget 'Epistola.Letter_Overview 'letters) '(pageSize 500))
(define (words text) `(Texts$Text (translations (Texts$Translation (languageCode "en_US") (text ,text)))))
(transform! (widget 'Epistola.Letter_Overview 'deleteLetter)
  (lambda (button)
    (with button 'action
      `(Pages$MicroflowClientAction (microflowSettings
         (Pages$MicroflowSettings (microflow Epistola.ACT_Letter_Delete)
           (parameterMappings (Pages$MicroflowParameterMapping (parameter Epistola.ACT_Letter_Delete.Letter) (variable (Pages$PageVariable (widget "letters")))))
           (confirmationInfo
             (Pages$ConfirmationInfo (question ,(words "Delete this letter? Documents that were made with it stay."))
               (proceedButtonCaption ,(words "Delete")) (cancelButtonCaption ,(words "Cancel"))))))))))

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
(flow! 'nanoflow 'ACT_Document_Start '(parameter Letter Epistola.Letter) '(parameter Document Epistola.Document)
  '(1 javascript-action Epistola.CurrentAddress (result Here))
  '(2 call Epistola.SUB_Document_Start (Letter "$Letter") (Document "$Document") (ReturnTo "$Here") (result Address))
  '(3 decision "$Address != empty and $Address != ''" (true 4) (false 5) (caption "Started?"))
  '(4 javascript-action Epistola.OpenAddress (Address "$Address") (goto 5))
  '(5 end))
(flow! 'nanoflow 'ACT_Document_Continue '(parameter Document Epistola.Document)
  '(1 call Epistola.SUB_Document_Continue (Document "$Document") (result Address))
  '(2 decision "$Address != empty and $Address != ''" (true 3) (false 4) (caption "Still waiting?"))
  '(3 javascript-action Epistola.OpenAddress (Address "$Address") (goto 4))
  '(4 end))
(document! 'ACT_Document_Continue "Opens the form again of a letter that was not completed. Put it behind a button in your list of documents.")

(create-page! 'Epistola
  `(page Epistola.Document_New (layout Atlas_Core.PopupLayout) (parameter Document Epistola.Document) (title "New letter")
     (placeholder Main
       ,(in-grid 'choiceGrid
         '(dynamic-text choiceIntroduction "Choose a letter. You can complete and check it before it is made." paragraph)
         '(list-view choices (microflow-source Epistola.DS_Letter_ByDocument (Document (page-parameter Document)))
           (action-button chooseLetter "Choose"
             (nanoflow-action Epistola.ACT_Document_Start (Letter (list-row choices)) (Document (page-parameter Document)))))))))
(set-widget! (widget 'Epistola.Document_New 'choices) '(pageSize 500))
(set-widget! (widget 'Epistola.Document_New 'chooseLetter) '(caption "{1}" Epistola.Letter.Name))

;; For who closed the tab, and for who did not come back to the page.
(flow! 'microflow 'SCE_Document_Update
  '(1 retrieve Documents (from Epistola.Document) (where "[Status = 'Waiting' or Status = 'Busy']") (range "0" "200") (sort (System.FileDocument.changedDate Ascending)))
  '(2 java-action Epistola.UpdateDocuments (Documents "$Documents") (result Updated)))
(create-scheduled-event! 'Epistola 'CollectDocuments 'Epistola.SCE_Document_Update (minutes-schedule 1) 'enabled)

;; Who may do what. A document itself gets its rules in the app, on its specialization.
(add-module-role! 'Epistola.Administrator "Links templates of Epistola to the data of the app.")
(add-module-role! 'Epistola.User "Makes letters with them.")
(grant! 'Epistola.Letter 'Epistola.Administrator 'read-only
  '(members (Name read-write) (Key read-write) (Offered read-write) (Letter_Subject read-write)))
(grant! 'Epistola.LetterField 'Epistola.Administrator 'read-only '(members (LetterField_Source read-write)))
(grant! 'Epistola.Subject 'Epistola.Administrator 'read-only)
(grant! 'Epistola.Source 'Epistola.Administrator 'read-only)
(grant! 'Epistola.TemplateOption 'Epistola.Administrator 'read-only)
(grant! 'Epistola.Letter 'Epistola.User 'none '(members (Name read-only)) '(xpath "[Offered = true()]"))
(for-each (lambda (name) (allow! (qualified name) 'Epistola.Administrator))
  '(Letter_Overview Letter_Edit TemplateOption_Select DS_Letter_All DS_TemplateOption_All DS_LetterField_ByLetter DS_Source_ByField
    ACT_Letter_ChangeSubject ACT_LetterField_Save ACT_Letter_Save ACT_Letter_Create ACT_Letter_Edit ACT_Letter_Delete))
(for-each (lambda (name) (allow! (qualified name) 'Epistola.User))
  '(Document_New DS_Letter_ByDocument SUB_Document_Start SUB_Document_Continue ACT_Document_Start ACT_Document_Continue))
(layout-domain-model! 'Epistola)
