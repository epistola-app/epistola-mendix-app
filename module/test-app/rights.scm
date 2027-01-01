;; An administrator who sets up letters, and an employee who makes them. Fictional users of an app on your own computer.
(add-module-role! 'Policy.User "Works with policies.")
(for-each (lambda (entity) (grant! entity 'Policy.User 'read-write 'create)) '(Policy.Customer Policy.BusinessCustomer Policy.Policy))
(for-each (lambda (entity) (grant! entity 'Policy.User 'read-only)) '(Policy.Coverage Policy.Claim Policy.PolicyDocument))
(for-each (lambda (name) (allow! name 'Policy.User))
  '(Policy.Policy_Overview Policy.Policy_View Policy.Comparison Policy.ACT_Policy_Create Policy.ACT_PolicyDocument_Create
    Policy.DS_PolicyDocument_ByPolicy Policy.ACT_PolicyDocument_Open Policy.Policy_New Policy.ACT_Policy_Save Policy.DS_Account
    Policy.DS_Policy_Example
    Policy.ACT_Epistola_PolicySchedule Policy.ACT_Epistola_ClaimOverview Policy.ACT_Epistola_RenewalLetter
    Policy.ACT_Mendix_PolicySchedule Policy.ACT_Mendix_ClaimOverview Policy.ACT_Mendix_RenewalLetter))
(add-module-roles! 'Administrator '(Epistola.Administrator Epistola.User Policy.User))
(add-module-roles! 'User '(Epistola.User Policy.User))
(set-security-level! 'production)
(set-demo-users! #t)
(for-each remove-demo-user! '(demo_administrator demo_user)) ; Of the empty app, with passwords that nobody knows.
(add-demo-user! 'demo_administrator "Local-dev-admin-1" 'Administration.Account 'Administrator)
(add-demo-user! 'demo_employee "Local-dev-user-1" 'Administration.Account 'User)
