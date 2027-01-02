;; The Epistola module. The code of its Java action is in javasource/.

(create-module! 'Epistola)

(define (constant! name type default documentation)
  (create-constant! 'Epistola name type default)
  (set-documentation! (string->symbol (string-append "Epistola." (symbol->string name))) documentation))

(constant! 'Url 'String "" "Address of Epistola, such as https://epistola.example.com. Different per environment.")
(constant! 'Tenant 'String "" "Key of your tenant in Epistola.")
(constant! 'ApiKey 'String "" "API key that may generate documents. Set it per environment, never in the model.")
(constant! 'Registry 'String "" "Registry that holds the catalog. Empty for the default of the server.")
(constant! 'Namespace 'String "" "Namespace of the catalog in Epistola.")
(constant! 'Catalog 'String "" "Key of the catalog that holds the converted templates.")
(constant! 'TimeoutInSeconds 'Integer "60" "How long a microflow waits for one document.")
(constant! 'FormInPopup 'Boolean "false"
 "Where employees complete a letter: true for a pop-up in this app, false for a page of Epistola. A pop-up needs this app and Epistola on https, and the address of this app under Form embedding addresses in Epistola. Until then letters open as a page, and the page Letters says what is missing. Different per environment.")

(create-java-action! 'Epistola
 '(java-action GenerateDocument
   (type-parameters Entity SecondEntity ListEntity)
   (parameters
    (Document String)
    (InputObject (Object (type-parameter Entity)))
    (SecondInputObject (Object (type-parameter SecondEntity)))
    (InputList (List (type-parameter ListEntity)))
    (Target (Object System.FileDocument))
    (Language String))
   (returns Void)
   (toolbox "Generate document with Epistola" "Epistola")))

(set-documentation! 'Epistola.GenerateDocument
 "Makes a PDF from a converted Document Template, or from a letter that an administrator added, and stores it in Target. Java, because the data that it collects differs per document.")

(define descriptions
 '((Document "Full name of the old Document Template, such as 'Sales.Invoice', or the name of a letter in microflows, such as 'welcome-letter'." #t)
   (InputObject "The object that the document is about. Leave empty if the document needs none." #f)
   (SecondInputObject "A second object, of another entity, for a document with two data views at the top." #f)
   (InputList "The objects of a document that has a list at the top." #f)
   (Target "The file that gets the PDF. Create it first; this action commits it." #t)
   (Language "Language code, such as 'nl_NL'. Leave empty for the language of the user." #f)))

(transform! 'Epistola.GenerateDocument
 (lambda (action)
  (with action 'actionParameters
   (map (lambda (parameter)
         (let ((entry (assq (string->symbol (property parameter 'name)) descriptions)))
          (with-entries parameter `((description ,(cadr entry)) (isRequired ,(car (cddr entry)))))))
        (part action 'actionParameters)))))

(transform! (unit 'ModuleSettings 'Epistola)
 (lambda (settings)
  (with (with settings 'version "0.1.0") 'jarDependencies
   '((JarDependency (groupId "app.epistola.contract") (artifactId "client-java") (version "2.2.0-rc.5"))
     (JarDependency (groupId "com.fasterxml.jackson.core") (artifactId "jackson-databind") (version "2.23.1"))
     (JarDependency (groupId "org.jsoup") (artifactId "jsoup") (version "1.24.1"))))))
