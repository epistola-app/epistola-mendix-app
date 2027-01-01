;; Who works with the demo, and in which language.

;; Mendix makes the demo users when the app starts, without their names.
(create-microflow! 'Policy
  '(microflow SUB_Account_Name (parameter UserName String) (parameter FullName String)
    (1 retrieve Account (from Administration.Account) (where "[Name = $UserName]") (first))
    (2 decision "$Account != empty" (true 3) (false 4) (caption "There?"))
    (3 change Account (set Administration.Account.FullName "$FullName") (commit))
    (4 merge)
    (5 end)))
(create-microflow! 'Policy
  '(microflow SUB_Account_NameAll
    (1 call Policy.SUB_Account_Name (UserName "'demo_employee'") (FullName "'Noor Visser'"))
    (2 call Policy.SUB_Account_Name (UserName "'demo_administrator'") (FullName "'Ruben Bakker'"))))

;; In the menu with languages, each calls itself what its speakers call it.
(create-microflow! 'Policy
  '(microflow SUB_Language_Name (parameter Code String) (parameter Name String)
    (1 retrieve Language (from System.Language) (where "[Code = $Code]") (first))
    (2 decision "$Language != empty" (true 3) (false 4) (caption "There?"))
    (3 change Language (set System.Language.Description "$Name") (commit))
    (4 merge)
    (5 end)))
(create-microflow! 'Policy
  '(microflow SUB_Language_NameAll
    (1 call Policy.SUB_Language_Name (Code "'en_US'") (Name "'English'"))
    (2 call Policy.SUB_Language_Name (Code "'nl_NL'") (Name "'Nederlands'"))
    (3 call Policy.SUB_Language_Name (Code "'de_DE'") (Name "'Deutsch'"))))
