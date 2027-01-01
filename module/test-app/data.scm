;; The policies that are there when the app starts. Fictional people, all with household insurance.

(define (number value) (number->string value))
(define (day text) (string-append "parseDateTimeUTC('" text "', 'yyyy-MM-dd')"))
(define (text value) (string-append "'" value "'"))

(create-microflow! 'Policy
  '(microflow SUB_Policy_AddCoverage
    (parameter Policy Policy.Policy) (parameter Name String) (parameter InsuredAmount Decimal) (parameter Premium Decimal) (parameter SortOrder Integer)
    (1 create Coverage Policy.Coverage (set Policy.Coverage.Name "$Name") (set Policy.Coverage.InsuredAmount "$InsuredAmount")
       (set Policy.Coverage.Premium "$Premium") (set Policy.Coverage.SortOrder "$SortOrder") (set Policy.Coverage_Policy "$Policy") (commit))
    (2 change Policy (set Policy.Policy.TotalPremium "$Policy/TotalPremium + $Premium") (commit))))

(define (coverage name insured premium order)
  `(call Policy.SUB_Policy_AddCoverage (Policy "$Policy") (Name ,(text name)) (InsuredAmount ,(number insured)) (Premium ,premium) (SortOrder ,(number order))))

(define (demo-policy! key policy start name born address postal-code city buildings premium . claim)
  (let ((flow (string->symbol (string-append "SUB_Demo_" key))))
    (create-microflow! 'Policy
      `(microflow ,flow
        ,@(numbered
          `((create Customer Policy.Customer
              (set Policy.Customer.FullName ,(text name)) (set Policy.Customer.BirthDate ,(day born)) (set Policy.Customer.Address ,(text address))
              (set Policy.Customer.PostalCode ,(text postal-code)) (set Policy.Customer.City ,(text city)) (commit))
            (create Policy Policy.Policy
              (set Policy.Policy.PolicyNumber ,(text policy)) (set Policy.Policy.StartDate ,(day start)) (set Policy.Policy.TotalPremium "0")
              (set Policy.Policy.Frequency "Policy.Frequency.Yearly") (set Policy.Policy.AutoRenew "true") (set Policy.Policy_Customer "$Customer") (commit))
            ,(coverage "Buildings" buildings premium 1)
            ,(coverage "Contents" 65000 "118.40" 2)
            ,(coverage "Liability" 1250000 "46.20" 3)
            ,@(if (null? claim) '()
                `((create Claim Policy.Claim (set Policy.Claim.ClaimNumber ,(text (car claim))) (set Policy.Claim.ReportedOn ,(day (cadr claim)))
                    (set Policy.Claim.Amount ,(car (cddr claim))) (set Policy.Claim_Policy "$Policy") (commit))))))))
    `(call ,(string->symbol (string-append "Policy." (symbol->string flow))))))

(define demo-policies
  (list
    (demo-policy! "Bakker" "2026-0817" "2026-02-01" "Daan Bakker" "1979-11-23" "Kievitlaan 8" "1791 GH" "Den Burg" 410000 "286.10" "S-2026-118" "2026-10-26" "1480.00")
    (demo-policy! "Yilmaz" "2026-0852" "2026-03-15" "Elif Yilmaz" "1991-06-14" "Rietkade 21" "3011 ND" "Rotterdam" 365000 "254.75")
    (demo-policy! "Hoekstra" "2026-0903" "2026-05-01" "Jelle Hoekstra" "1968-02-09" "Terpstraat 4" "8911 KL" "Leeuwarden" 298000 "208.00" "S-2026-131" "2026-11-19" "615.50")
    (demo-policy! "Peters" "2026-0944" "2026-06-10" "Mila Peters" "1988-09-30" "Molenpad 57" "5611 ZE" "Eindhoven" 342000 "238.70")
    (demo-policy! "Amrani" "2026-1012" "2026-08-01" "Youssef Amrani" "1985-01-17" "Sluisweg 13" "1441 RB" "Purmerend" 377000 "263.10")
    (demo-policy! "Dijk" "2026-1077" "2026-09-20" "Anouk van Dijk" "1994-12-05" "Wilgenhof 2" "2312 GX" "Leiden" 455000 "317.50")
    (demo-policy! "Jansen" "2026-1103" "2026-10-01" "Robin Jansen" "1972-07-28" "Zandpad 90" "6811 DG" "Arnhem" 321000 "224.05" "S-2026-144" "2026-12-08" "2275.00")
    (demo-policy! "Smit" "2026-1140" "2026-11-15" "Koen Smit" "1982-04-03" "Dorpsdijk 31" "4331 CS" "Middelburg" 289000 "201.70")
    (demo-policy! "Nguyen" "2026-1158" "2026-12-01" "Linh Nguyen" "1996-10-21" "Veenstraat 6" "9711 LT" "Groningen" 334000 "233.10")))

(create-microflow! 'Policy `(microflow SUB_Demo_Create ,@(numbered (cons '(call Policy.SUB_Policy_Create (result Example)) demo-policies))))
