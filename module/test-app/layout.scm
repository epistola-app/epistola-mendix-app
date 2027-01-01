;; What every page shares: a bar at the top, with the name of the insurer and of who is signed in. The looks are in theme/web.

(create-microflow! 'Policy
  '(microflow DS_Account (returns Administration.Account)
    (1 retrieve Account (from Administration.Account) (where "[id = '[%CurrentUser%]']") (first))
    (2 end "$Account")))
(create-snippet! 'Policy
  '(snippet Policy.Who
    (container who
      (data-view account (microflow-source Policy.DS_Account) (dynamic-text accountName "{1}" Administration.Account.FullName))
      (action-button signOut "Sign out" (SignOutClientAction))
      (class "who"))))
(copy-layout! 'Atlas_Core.Atlas_TopBar 'Policy 'App '(without snippetCall1 staticImage1))
(define (columns-of layout) (select layout (selector Layout (descendant LayoutGridColumn))))
(define bar (filter (lambda (column) (memv (property column 'weight) '(-1 -2))) (columns-of 'Policy.App)))
(define brand (car (add-widget! (car bar) (container 'brand (dynamic-text 'brandName "Polderwacht")))))
(set-widget! brand '(class "brand"))
(add-widget! (car (reverse bar)) (snippet-call 'who 'Policy.Who))

(define (in-grid name . widgets) `(layout-grid ,name (layout-grid-row (layout-grid-column 12 ,@widgets))))
(define (stack! page) ; Columns below each other on a phone and a tablet. Without this, they only get narrower.
  (for-each
    (lambda (column) (transform! column (lambda (data) (with (with data 'phoneWeight 12) 'tabletWeight 12))))
    (select page (selector Page (descendant LayoutGridColumn)))))
