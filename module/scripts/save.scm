;; The end of every script: save the app, unless Mendix finds an error in it.
(let ((errors (app-diagnostics 'error)))
  (if (pair? errors) (error "Mendix finds errors in the model" errors)))
(save!)
