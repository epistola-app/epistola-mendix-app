;; (translate! scope language ("text" "translation") ...): gives every text of a module its translation, and refuses to go on when
;; one is missing. So a new text on a page comes with a translation, or the build says which one.

(define (only-a-value? text) ; Such as "{1}, {2}": there is nothing to translate.
  (not (pair? (filter (lambda (character) (or (char<=? #\a character #\z) (char<=? #\A character #\Z))) (string->list text)))))

(define (translate! scope language . words)
  (let ((missing
          (filter (lambda (text) text)
            (map (lambda (row) ; (text document wording element)
                   (let* ((wording (cadr (cdr row))) (found (assoc wording words)))
                     (cond (found (set-translation! (cadr (cddr row)) language (cadr found)) #f)
                           ((or (not wording) (only-a-value? wording)) #f)
                           (else (list (cadr row) wording)))))
                 (cddr (untranslated-view scope language))))))
    (if (pair? missing) (error "These texts have no translation" language missing))))
