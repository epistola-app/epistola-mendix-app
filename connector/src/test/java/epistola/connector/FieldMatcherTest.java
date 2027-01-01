package epistola.connector;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import epistola.connector.SourceEntity.Kind;
import epistola.connector.SourceFields.Source;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.junit.jupiter.api.Test;

class FieldMatcherTest {

    /** The labels of the sources that a schema gets, by the path of the field. */
    private static Map<String, String> match(FakeEntity subject, String schema) {
        Map<String, String> result = new TreeMap<>();
        FieldMatcher.match(DataContractTest.fields(schema), subject.name(), SourceFields.of(subject), Map.of())
                .forEach((field, source) -> result.put(field, source.label()));
        return result;
    }

    @Test
    void offersWhatIsAroundTheSubject() {
        assertEquals(
                List.of(
                        "Policy number",
                        "Start date",
                        "Total premium",
                        "Frequency",
                        "Auto renew",
                        "Customer › Full name",
                        "Customer › Address",
                        "Customer › Postal code",
                        "Customer › City",
                        "Coverage (list)",
                        "Coverage › Name",
                        "Coverage › Insured amount",
                        "Coverage › Premium",
                        "Coverage › Sort order"),
                SourceFields.of(FakeEntity.policy()).stream().map(Source::label).toList());
    }

    @Test
    void findsTheSameNamesInGroupsAndLists() {
        assertEquals(
                Map.of(
                        "policy_number", "Policy number",
                        "startDate", "Start date",
                        "customer/fullName", "Customer › Full name",
                        "coverages", "Coverage (list)",
                        "coverages/*/insuredAmount", "Coverage › Insured amount"),
                match(FakeEntity.policy(), """
                        {'properties': {
                          'policy_number': {'type': 'string'},
                          'startDate': {'type': 'string', 'format': 'date'},
                          'customer': {'type': 'object', 'properties': {'fullName': {'type': 'string'}}},
                          'coverages': {'type': 'array', 'items': {'type': 'object', 'properties': {
                            'insuredAmount': {'type': 'number'}, 'reason': {'type': 'string'}}}},
                          'reason': {'type': 'string'}}}"""));
    }

    @Test
    void findsTheSubjectAsAGroup() {
        assertEquals(
                Map.of("policy/policyNumber", "Policy number", "policy/customer/city", "Customer › City"),
                match(FakeEntity.policy(), """
                        {'properties': {'policy': {'type': 'object', 'properties': {
                          'policyNumber': {'type': 'string'},
                          'customer': {'type': 'object', 'properties': {'city': {'type': 'string'}}}}}}}"""));
    }

    @Test
    void findsASingleNameOnlyWhenOneObjectHasIt() {
        String city = "{'properties': {'city': {'type': 'string'}}}";
        assertEquals(Map.of("city", "Customer › City"), match(FakeEntity.policy(), city));
        FakeEntity withBroker = FakeEntity.policy()
                .belongsTo("Policy.Policy_Broker", new FakeEntity("Policy.Broker").with("City", Kind.TEXT));
        assertEquals(Map.of(), match(withBroker, city));
    }

    @Test
    void callsAnotherPolicyByWhatItIs() {
        FakeEntity subject = FakeEntity.policy();
        subject.belongsTo("Policy.Policy_Replaces", subject);
        List<String> labels =
                SourceFields.of(subject).stream().map(Source::label).toList();
        assertTrue(labels.contains("Replaces › Policy number"), labels.toString());
        assertTrue(labels.stream().noneMatch(label -> label.startsWith("Policy ›")), labels.toString());
        // And the letter stays about the policy itself.
        assertEquals(
                Map.of("policyNumber", "Policy number"),
                match(subject, "{'properties': {'policyNumber': {'type': 'string'}}}"));
    }

    @Test
    void takesNoneWhenTwoFitEquallyWell() {
        // The city that the policy remembers, and the city of its customer now.
        FakeEntity subject = FakeEntity.policy().with("CustomerCity", Kind.TEXT);
        assertEquals(Map.of(), match(subject, "{'properties': {'customerCity': {'type': 'string'}}}"));
    }

    @Test
    void doesNotTakeTheDataOfSomebodyElse() {
        // The policy has a customer with a city, but no broker.
        assertEquals(Map.of(), match(FakeEntity.policy(), """
                {'properties': {'broker': {'type': 'object', 'properties': {'city': {'type': 'string'}}},
                                'name': {'type': 'string'}}}"""));
    }

    @Test
    void tellsTwoAssociationsToOneEntityApart() {
        FakeEntity person = new FakeEntity("Policy.Person").with("City", Kind.TEXT);
        FakeEntity policy = new FakeEntity("Policy.Policy")
                .belongsTo("Policy.Policy_Insured", person)
                .belongsTo("Policy.Policy_Broker", person);
        assertEquals(
                List.of("Insured › City", "Broker › City"),
                SourceFields.of(policy).stream().map(Source::label).toList());
        assertEquals(Map.of("broker/city", "Broker › City"), match(policy, """
                {'properties': {'broker': {'type': 'object', 'properties': {'city': {'type': 'string'}}}}}"""));
    }

    @Test
    void wantsTheRightType() {
        assertEquals(Map.of(), match(FakeEntity.policy(), """
                {'properties': {'startDate': {'type': 'string'}, 'policyNumber': {'type': 'integer'},
                                'totalPremium': {'type': 'integer'}, 'autoRenew': {'type': 'string'}}}"""));
    }

    private static Source source(String label) {
        return SourceFields.of(FakeEntity.policy()).stream()
                .filter(source -> source.label().equals(label))
                .findFirst()
                .orElseThrow();
    }

    @Test
    void keepsWhatSomebodyChose() {
        var fields = DataContractTest.fields("""
                {'properties': {'city': {'type': 'string'},
                  'insured': {'type': 'array', 'items': {'type': 'object', 'properties': {'name': {'type': 'string'}}}}}}""");
        var given = Map.of("city", source("Customer › Address"), "insured", source("Coverage (list)"));
        var matches = FieldMatcher.match(fields, "Policy.Policy", SourceFields.of(FakeEntity.policy()), given);
        assertEquals("Customer › Address", matches.get("city").label());
        assertEquals("Coverage › Name", matches.get("insured/*/name").label());
    }

    @Test
    void offersOnlyWhatFits() {
        List<Source> sources = SourceFields.of(FakeEntity.policy());
        assertEquals(List.of(source("Total premium")), FieldMatcher.choices(DataContract.Type.NUMBER, sources, null));
        assertEquals(
                List.of(source("Coverage › Name"), source("Coverage › Sort order")),
                FieldMatcher.choices(DataContract.Type.TEXT, sources, source("Coverage (list)")));
        assertEquals(List.of(source("Coverage (list)")), FieldMatcher.choices(DataContract.Type.LIST, sources, null));
        assertEquals(List.of(), FieldMatcher.choices(DataContract.Type.OTHER, sources, null));
    }
}
