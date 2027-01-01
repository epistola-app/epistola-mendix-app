package epistola.connector;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import epistola.connector.EpistolaDocuments.Catalog;
import epistola.connector.EpistolaDocuments.Pdf;
import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

/** From objects in the app to a PDF, against the Epistola of the test app; module/test-app.sh runs this. */
@EnabledIfEnvironmentVariable(named = "EPISTOLA_URL", matches = ".+")
class EpistolaIT {

    private static final Catalog CATALOG =
            new Catalog(env("EPISTOLA_REGISTRY"), env("EPISTOLA_NAMESPACE"), env("EPISTOLA_CATALOG"));

    private static String env(String name) {
        return System.getenv(name);
    }

    private static EpistolaDocuments epistola(String key) {
        return new EpistolaDocuments(
                URI.create(env("EPISTOLA_URL")), env("EPISTOLA_TENANT"), key, Duration.ofSeconds(40));
    }

    private static String print(String document, String language) throws Exception {
        DocumentMapping mapping = DataAssemblerTest.mapping(document);
        Map<String, Object> data =
                new DataAssembler(mapping, List.of(FakeObject.policy()), language, ZoneId.of("Asia/Tokyo")).assemble();
        EpistolaDocuments epistola = epistola(env("EPISTOLA_API_KEY"));
        Pdf pdf = epistola.generate(CATALOG, mapping, language, data);
        Path file = Files.createDirectories(Path.of("build", "documents")).resolve(document + "-" + language + ".pdf");
        Files.write(file, pdf.content());
        epistola.forget(pdf);
        Path text = file.resolveSibling(file.getFileName() + ".txt");
        Process process = new ProcessBuilder("pdftotext", "-layout", file.toString(), text.toString()).start();
        try {
            assertTrue(process.waitFor(10, TimeUnit.SECONDS) && process.exitValue() == 0);
        } finally {
            process.destroyForcibly();
        }
        return Files.readString(text).replaceAll("\\s+", " ");
    }

    @Test
    void printsAPolicyInDutch() throws Exception {
        String text = print("PolicySchedule", "nl_NL");
        for (String expected : List.of(
                "Polisblad", "2027-0042", "Sanne de Vries", "3511 AB", "04-01-2027", "Ja", "1.810,50", "Yearly (nl)")) {
            assertTrue(text.contains(expected), expected + " is not in: " + text);
        }
        assertTrue(text.indexOf("Fire") < text.indexOf("Storm"), "The coverages are not sorted: " + text);
    }

    @Test
    void printsAPolicyInEnglish() throws Exception {
        String text = print("PolicySchedule", "en_US");
        for (String expected : List.of("Policy schedule", "1/4/2027", "Yes", "1,810.50", "125,000.00")) {
            assertTrue(text.contains(expected), expected + " is not in: " + text);
        }
    }

    @Test
    void printsFormattedText() throws Exception {
        String text = print("RenewalLetter", "en_US");
        assertTrue(text.contains("Thank you, Sanne & co.") && text.contains("Café cover"), text);
        assertTrue(text.contains("5. Notice") && text.contains("6. Refund") && text.contains("9. Complaints"), text);
    }

    @Test
    void explainsWhatEpistolaRefuses() throws IOException {
        DocumentMapping mapping = DataAssemblerTest.mapping("PolicySchedule");
        var refused = assertThrows(
                EpistolaException.class, () -> epistola("wrong").generate(CATALOG, mapping, "en_US", Map.of()));
        assertTrue(refused.getMessage().contains("401"), refused.getMessage());
        var failed = assertThrows(
                EpistolaException.class,
                () -> epistola(env("EPISTOLA_API_KEY"))
                        .generate(CATALOG, mapping, "en_US", Map.of("Policy", Map.of("AutoRenew", "maybe"))));
        assertTrue(failed.getMessage().contains("could not make Policy.PolicySchedule"), failed.getMessage());
        assertEquals(EpistolaException.class, failed.getClass());
    }
}
