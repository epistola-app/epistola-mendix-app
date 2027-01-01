;; A fictional insurer, with the same names as converter/test/demo-app.ts.
(create-module! 'Policy)
(add-domain!
 '(domain Policy
   (entities
    (Customer (attributes (FullName String 200) (BirthDate DateTime (localize #f)) (Address String 200) (PostalCode String 10) (City String 100)))
    (Policy (attributes (PolicyNumber String 20) (StartDate DateTime) (TotalPremium Decimal)
                        (Frequency Enumeration Policy.Frequency) (AutoRenew Boolean) (Remarks String unlimited)))
    (Coverage (attributes (Name String 200) (InsuredAmount Decimal) (Premium Decimal) (SortOrder Integer)))
    (BusinessCustomer (attributes (RegistrationNumber String 20)) (generalization Policy.Customer))
    (PolicyDocument (attributes) (generalization Epistola.Document))
    (Claim (attributes (ClaimNumber String 20) (ReportedOn DateTime) (Amount Decimal))))
   (associations
    (Policy_Customer Policy.Policy Policy.Customer)
    (Policy_Replaces Policy.Policy Policy.Policy) ; The policy before this one.
    (Coverage_Policy Policy.Coverage Policy.Policy)
    (Claim_Policy Policy.Claim Policy.Policy)
    (PolicyDocument_Policy Policy.PolicyDocument Policy.Policy))
   (enumerations
    (Frequency (Monthly "per month") (Yearly "per year")))))
(create-image-collection! 'Policy
 '(image-collection Images
   (image "Logo" png (file "logo.png"))))
(set-language! "nl_NL")
(set-language! "de_DE")
(set-enumeration-caption! 'Policy.Frequency 'Monthly "nl_NL" "per maand")
(set-enumeration-caption! 'Policy.Frequency 'Yearly "nl_NL" "per jaar")
(set-enumeration-caption! 'Policy.Frequency 'Monthly "de_DE" "monatlich")
(set-enumeration-caption! 'Policy.Frequency 'Yearly "de_DE" "jährlich")
