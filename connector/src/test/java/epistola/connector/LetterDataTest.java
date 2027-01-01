package epistola.connector;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import epistola.connector.DataContract.Field;
import epistola.connector.DataContract.Type;
import epistola.connector.LetterData.Link;
import epistola.connector.SourceEntity.Kind;
import java.math.BigDecimal;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class LetterDataTest {

    private static final ZoneId AMSTERDAM = ZoneId.of("Europe/Amsterdam");
    private static final String CUSTOMER = "Policy.Policy_Customer/Policy.Customer/Policy.Customer.";
    private static final String COVERAGE = "Policy.Coverage_Policy/Policy.Coverage";

    private static Map<String, Object> collect(FakeObject subject, Link... links) {
        return LetterData.collect(List.of(links), subject, "nl_NL", AMSTERDAM);
    }

    /** The links that the matcher makes for a schema. */
    private static Link[] links(String schema) {
        List<Field> fields = DataContractTest.fields(schema);
        FakeEntity subject = FakeEntity.policy();
        var sources = FieldMatcher.match(fields, subject.name(), SourceFields.of(subject), Map.of());
        return fields.stream()
                .filter(field -> sources.containsKey(field.path()))
                .map(field -> new Link(
                        field.path(),
                        field.type(),
                        sources.get(field.path()).path(),
                        sources.get(field.path()).kind()))
                .toArray(Link[]::new);
    }

    @Test
    void collectsWhatTheMatcherLinked() {
        assertEquals(
                Map.of(
                        "policyNumber", "2027-0042",
                        "startDate", "2027-01-04",
                        "frequency", "Yearly (nl)",
                        "customer", Map.of("fullName", "Sanne de Vries", "city", "Utrecht"),
                        "coverages",
                                List.of(
                                        Map.of("name", "Storm", "premium", new BigDecimal("310.25")),
                                        Map.of("name", "Fire", "premium", new BigDecimal("1500.25")))),
                collect(FakeObject.policy(), links("""
                        {'properties': {
                          'policyNumber': {'type': 'string'}, 'reason': {'type': 'string'},
                          'startDate': {'type': 'string', 'format': 'date'}, 'frequency': {'type': 'string'},
                          'customer': {'type': 'object', 'properties': {
                            'fullName': {'type': 'string'}, 'city': {'type': 'string'}}},
                          'coverages': {'type': 'array', 'items': {'type': 'object', 'properties': {
                            'name': {'type': 'string'}, 'premium': {'type': 'number'}}}}}}""")));
    }

    @Test
    void leavesOutWhatTheAppDoesNotKnow() {
        assertEquals(
                Map.of("coverages", List.of()),
                collect(
                        new FakeObject("Policy.Policy").set("PolicyNumber", " "),
                        new Link("number", Type.TEXT, "Policy.Policy.PolicyNumber", Kind.TEXT),
                        new Link("customer/city", Type.TEXT, CUSTOMER + "City", Kind.TEXT),
                        new Link("coverages", Type.LIST, COVERAGE, null)));
    }

    @Test
    void givesATimeWithItsDate() {
        assertEquals(
                Map.of("from", "2027-01-04T00:30:00"),
                collect(
                        FakeObject.policy(),
                        new Link("from", Type.DATE_TIME, "Policy.Policy.StartDate", Kind.DATE_TIME)));
    }

    @Test
    void refusesToChooseBetweenObjects() {
        FakeObject twoCustomers = FakeObject.policy()
                .link("Policy.Policy_Customer", new FakeObject("Policy.Customer").set("City", "Zwolle"));
        var refused = assertThrows(
                IllegalArgumentException.class,
                () -> collect(twoCustomers, new Link("city", Type.TEXT, CUSTOMER + "City", Kind.TEXT)));
        assertTrue(refused.getMessage().contains("more than one"), refused.getMessage());
    }

    @Test
    void refusesAListThatGetsItsItemsFromElsewhere() {
        assertThrows(
                IllegalArgumentException.class,
                () -> collect(
                        FakeObject.policy(),
                        new Link("coverages", Type.LIST, COVERAGE, null),
                        new Link("coverages/*/name", Type.TEXT, CUSTOMER + "FullName", Kind.TEXT)));
    }
}
