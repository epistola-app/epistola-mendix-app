package epistola.connector;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.time.Instant;
import java.time.ZoneId;
import java.util.Date;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class DataAssemblerTest {

    private static final ZoneId AMSTERDAM = ZoneId.of("Europe/Amsterdam");

    static DocumentMapping mapping(String document) throws IOException {
        try (var file = DataAssemblerTest.class.getResourceAsStream("/epistola/Policy." + document + ".json")) {
            return DocumentMapping.read(file);
        }
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> policy(FakeObject input, String language, ZoneId zone) throws IOException {
        return (Map<String, Object>) new DataAssembler(mapping("PolicySchedule"), List.of(input), language, zone)
                .assemble()
                .get("Policy");
    }

    @Test
    void followsAssociationsInBothDirections() throws IOException {
        Map<String, Object> policy = policy(FakeObject.policy(), "en_US", AMSTERDAM);
        assertEquals("Sanne de Vries", ((Map<?, ?>) policy.get("Customer")).get("FullName"));
        assertEquals(
                List.of("Storm", "Fire"),
                ((List<?>) policy.get("Coverage"))
                        .stream().map(c -> ((Map<?, ?>) c).get("Name")).toList());
    }

    @Test
    void sendsOnlyWhatTheDocumentUses() throws IOException {
        assertFalse(policy(FakeObject.policy(), "en_US", AMSTERDAM).containsKey("Remarks"));
    }

    @Test
    void givesTheDateThatTheUserSees() throws IOException {
        assertEquals(
                "2027-01-04T00:30:00",
                policy(FakeObject.policy(), "en_US", AMSTERDAM).get("StartDate"));
        assertEquals(
                "2027-01-04T08:30:00",
                policy(FakeObject.policy(), "en_US", ZoneId.of("Asia/Tokyo")).get("StartDate"));
        assertEquals(
                "2027-01-03T18:30:00",
                policy(FakeObject.policy(), "en_US", ZoneId.of("America/New_York"))
                        .get("StartDate"));
    }

    @Test
    void keepsADateThatIsTheSameForEverybody() throws IOException {
        for (String zone : List.of("America/New_York", "Europe/Amsterdam", "Asia/Tokyo")) {
            FakeObject policy = new FakeObject("Policy.Policy")
                    .setForEverybody("StartDate", Date.from(Instant.parse("2027-01-04T00:00:00Z")));
            assertEquals(
                    "2027-01-04T00:00:00",
                    policy(policy, "en_US", ZoneId.of(zone)).get("StartDate"),
                    zone);
        }
    }

    @Test
    void translatesEnumerationsAndFallsBackToTheFirstLanguage() throws IOException {
        assertEquals(
                "Yearly (nl)", policy(FakeObject.policy(), "nl_NL", AMSTERDAM).get("Frequency"));
        assertEquals(
                "Yearly (en)", policy(FakeObject.policy(), "de_DE", AMSTERDAM).get("Frequency"));
    }

    @Test
    void leavesOutWhatIsEmpty() throws IOException {
        Map<String, Object> policy = policy(new FakeObject("Policy.Policy"), "en_US", AMSTERDAM);
        assertFalse(policy.containsKey("Customer"));
        assertFalse(policy.containsKey("StartDate"));
        assertEquals(List.of(), policy.get("Coverage"));
    }

    @Test
    void saysWhichObjectIsMissing() {
        var error = assertThrows(
                IllegalArgumentException.class, () -> policy(new FakeObject("Policy.Claim"), null, AMSTERDAM));
        assertTrue(error.getMessage().contains("needs an object of Policy.Policy"));
    }

    @Test
    void refusesAMappingOfANewerFormat() {
        var file = new java.io.ByteArrayInputStream("{\"formatVersion\":2,\"document\":\"A.B\"}".getBytes());
        assertTrue(assertThrows(IOException.class, () -> DocumentMapping.read(file))
                .getMessage()
                .contains("format 2"));
    }
}
