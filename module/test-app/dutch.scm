;; The pages of the insurer in Dutch. Its letters are only there in English.
(translate! 'Policy "nl_NL"
  '("Policies" "Polissen") '("Policy" "Polis") '("Policy {1}" "Polis {1}") '("Letters" "Brieven") '("New policy" "Nieuwe polis")
  '("Every new policy gets its welcome letter at once. Open a policy to make another one."
    "Elke nieuwe polis krijgt meteen een welkomstbrief. Open een polis om een andere brief te maken.")
  '("Letters to complete" "Brieven om aan te vullen") '("{1}, policy {2}" "{1}, polis {2}") '("Continue" "Verder") '("Open" "Openen")
  '("Policyholder" "Verzekeringnemer") '("City" "Woonplaats") '("Start date" "Ingangsdatum") '("Premium per year (€)" "Premie per jaar (€)")
  '("Search by policy number or name" "Zoek op polisnummer of naam") '("Search policies" "Polissen zoeken")
  '("Export progress" "Voortgang van de export") '("Cancel data export" "Export annuleren") '("Select row" "Rij selecteren") '("Select all rows" "Alle rijen selecteren")
  ;; One policy
  '("New letter" "Nieuwe brief") '("No letters yet." "Nog geen brieven.") '("Cover" "Dekking") '("Insured for € {1}" "Verzekerd voor € {1}")
  '("Claims" "Schades") '("Reported on {1}" "Gemeld op {1}") '("No claims on this policy." "Geen schades op deze polis.")
  '("Born on {1}" "Geboren op {1}") '("Automatic renewal" "Automatisch verlengen")
  ;; A new policy
  '("Date of birth" "Geboortedatum") '("Address" "Adres") '("Postal code" "Postcode") '("Starts on" "Gaat in op")
  '("Create policy" "Polis maken") '("Cancel" "Annuleren") '("Making the policy and its welcome letter…" "De polis en de welkomstbrief worden gemaakt…")
  '("Enter a name." "Vul een naam in.") '("Enter the day on which the policy starts." "Vul de dag in waarop de polis ingaat.")
  '("The policy is there, but without a welcome letter. {1}" "De polis is er, maar zonder welkomstbrief. {1}")
  ;; The old templates
  '("Old templates" "Oude sjablonen") '("Documents" "Documenten") '("What they print" "Wat erin komt")
  '("These documents were made as Document Templates, which Mendix removes in version 12, and then converted for Epistola. Make them both ways and compare. They follow the language that you choose at the top."
    "Deze documenten zijn gemaakt als Document Templates, die Mendix in versie 12 verwijdert, en daarna omgezet voor Epistola. Maak ze op beide manieren en vergelijk. Ze volgen de taal die je bovenaan kiest.")
  '("Policy schedule" "Polisblad") '("With a table of the cover and a formatted remark" "Met een tabel van de dekking en een opgemaakte opmerking")
  '("Claim overview" "Schadeoverzicht") '("A list of claims, with their total" "Een lijst van schades, met het totaal")
  '("Renewal letter" "Verlengingsbrief") '("A letter with an address and a logo" "Een brief met een adres en een logo")
  '("With Epistola" "Met Epistola") '("With Mendix itself" "Met Mendix zelf") '("Policy number" "Polisnummer") '("Total premium" "Totale premie")
  ;; Everywhere
  '("Sign out" "Uitloggen") '("Toggle Menu" "Menu openen of sluiten") '("Polderwacht" "Polderwacht"))
(for-each ; The menu belongs to no module: (text document wording element).
  (lambda (row)
    (let ((found (assoc (cadr (cdr row)) '(("Policies" "Polissen") ("Letters" "Brieven") ("Old templates" "Oude sjablonen")))))
      (if (and found (eq? (cadr row) 'NavigationDocument)) (set-translation! (cadr (cddr row)) "nl_NL" (cadr found)))))
  (cddr (untranslated-view 'app "nl_NL")))
