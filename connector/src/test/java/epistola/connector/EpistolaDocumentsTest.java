package epistola.connector;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import epistola.connector.EpistolaDocuments.Catalog;
import epistola.connector.EpistolaDocuments.FormInPage;
import epistola.connector.EpistolaDocuments.Pdf;
import epistola.connector.EpistolaDocuments.Progress;
import epistola.connector.EpistolaDocuments.State;
import epistola.connector.EpistolaDocuments.Template;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** What the client sends, against a server that plays Epistola. */
class EpistolaDocumentsTest {

    private static final String JOB = "3ff9ca44-ae61-45c4-8c01-8ffa803b02cf";
    private static final String DOCUMENT = "2735f866-2962-4514-855a-cd721abc4663";
    private static final byte[] PDF = "%PDF-1.7".getBytes(StandardCharsets.UTF_8);

    private record Request(String line, Map<String, List<String>> headers, String body) {
        String header(String name) {
            return headers.getOrDefault(name, List.of("missing")).getFirst();
        }
    }

    private final List<Request> requests = new CopyOnWriteArrayList<>();
    private DocumentMapping mapping;
    private HttpServer server;
    /** The answers to the question how far the job is; the last one repeats. */
    private List<String> statuses = List.of("pending", "in-progress", "completed");

    /** What Epistola answers to the request for a document, instead of taking it. */
    private String refusal;

    private int refusalStatus;

    /** What Epistola says about itself; null when it is not there. */
    private String pong;

    private String templates = releases("{\"version\": \"1.2.0\", \"releaseId\": \"r3\"}, {\"version\": \"1.1.0\"}");

    private static String releases(String releases) {
        return "{\"items\": [{\"key\": \"letter\", \"name\": \"A letter\", \"releases\": [" + releases + "]}]}";
    }

    @BeforeEach
    void start() throws IOException {
        mapping = DataAssemblerTest.mapping("PolicySchedule");
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/", this::answer);
        server.start();
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void answer(HttpExchange exchange) throws IOException {
        String path = exchange.getRequestURI().toString().replace("/api/tenants/my-tenant", "");
        String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
        requests.add(
                new Request(exchange.getRequestMethod() + " " + path, Map.copyOf(exchange.getRequestHeaders()), body));
        switch (path) {
            case "/api/ping" -> {
                if ("silence".equals(pong)) {
                    return; // Takes the question, and never answers it.
                }
                reply(exchange, pong == null ? 503 : 200, String.valueOf(pong));
            }
            case "/documents/generate" -> {
                if (refusal == null) {
                    reply(exchange, 202, "{\"requestId\": \"" + JOB + "\"}");
                } else {
                    exchange.getResponseHeaders().add("Content-Type", "application/problem+json");
                    reply(exchange, refusalStatus, refusal);
                }
            }
            case "/documents/jobs/" + JOB -> {
                if (refusal != null) {
                    exchange.getResponseHeaders().add("Content-Type", "application/problem+json");
                    reply(exchange, refusalStatus, refusal);
                    break;
                }
                long asked = requests.stream()
                        .filter(request -> request.line().endsWith("/jobs/" + JOB))
                        .count();
                reply(
                        exchange,
                        200,
                        "{\"requestId\": \"" + JOB + "\", \"status\": \""
                                + statuses.get((int) Math.min(asked, statuses.size()) - 1) + "\"}");
            }
            case "/documents/jobs/" + JOB + "/items", "/documents/jobs/" + JOB + "/items?page=0&size=1" ->
                reply(
                        exchange,
                        200,
                        "{\"items\": [{\"status\": \"completed\", \"documentId\": \"" + DOCUMENT + "\"}]}");
            case "/documents/" + DOCUMENT + "/content" -> reply(exchange, 200, new String(PDF, StandardCharsets.UTF_8));
            case "/documents/" + DOCUMENT -> exchange.sendResponseHeaders(204, -1);
            case "/catalogs?page=0&size=100" ->
                reply(
                        exchange,
                        200,
                        "{\"items\": [{\"registry\": \"r\", \"namespace\": \"n\", \"catalogKey\": \"c\"}]}");
            case "/catalogs/r/n/c/templates?page=0&size=100" -> reply(exchange, 200, templates);
            case "/catalogs/r/n/c/releases/1.2.0/templates/letter",
                    "/catalogs/r/n/c/releases/draft1/templates/letter" ->
                reply(
                        exchange,
                        200,
                        "{\"key\": \"letter\", \"dataModel\": {\"properties\": {\"city\": {\"type\": \"string\"}}}}");
            default -> exchange.sendResponseHeaders(500, -1);
        }
        exchange.close();
    }

    private static void reply(HttpExchange exchange, int status, String body) throws IOException {
        byte[] content = body.getBytes(StandardCharsets.UTF_8);
        exchange.sendResponseHeaders(status, content.length);
        exchange.getResponseBody().write(content);
    }

    private EpistolaDocuments epistola(Duration patience) {
        URI url = URI.create("http://127.0.0.1:" + server.getAddress().getPort() + "/");
        return new EpistolaDocuments(url, "my-tenant", "secret", patience);
    }

    private Pdf generate(Duration patience) {
        return epistola(patience)
                .generate(
                        new Catalog(null, "sales", "letters"),
                        mapping,
                        "nl_NL",
                        Map.of("Policy", Map.of("PolicyNumber", "2027-0042")));
    }

    @Test
    void getsThePdfAndDeletesItInEpistolaWhenTheAppSaysSo() {
        Pdf pdf = generate(Duration.ofSeconds(10));
        assertArrayEquals(PDF, pdf.content());
        assertFalse(
                requests.stream().anyMatch(request -> request.line().startsWith("DELETE")),
                "the app has not stored it");
        epistola(Duration.ofSeconds(1)).forget(pdf);
        assertEquals(
                List.of(
                        "POST /documents/generate",
                        "GET /documents/jobs/" + JOB,
                        "GET /documents/jobs/" + JOB,
                        "GET /documents/jobs/" + JOB,
                        "GET /documents/jobs/" + JOB + "/items",
                        "GET /documents/" + DOCUMENT + "/content",
                        "DELETE /documents/" + DOCUMENT),
                requests.stream().map(Request::line).toList());
    }

    /** The section "Client identity" of the contract. */
    @Test
    void saysWhoItIsInEveryRequest() {
        generate(Duration.ofSeconds(10));
        String version = System.getProperty("version");
        for (Request request : requests) {
            assertTrue(
                    request.header("User-agent")
                            .matches("epistola-contract/\\d+\\.\\d+\\.\\d+(-\\S+)? epistola-mendix/" + version),
                    request.header("User-agent"));
            assertFalse(request.header("X-ep-node-id").isBlank());
            assertFalse(request.header("X-ep-node-id").equals("missing"));
            assertEquals("ApiKey secret", request.header("Authorization"));
        }
    }

    @Test
    void leavesTheRegistryOutWhenThereIsNone() {
        generate(Duration.ofSeconds(10));
        String body = requests.getFirst().body();
        assertFalse(body.contains("registry"), body);
        assertTrue(body.contains("\"variantKey\":\"nl-nl\""), body);
        assertEquals("application/vnd.epistola.v2+json", requests.getFirst().header("Content-type"));
    }

    private String failure() {
        return assertThrows(EpistolaException.class, () -> generate(Duration.ofSeconds(10)))
                .getMessage();
    }

    @Test
    void explainsWhyThereIsNoDocument() {
        statuses = List.of("failed\", \"errorMessage\": \"No font");
        String message = failure();
        assertTrue(message.startsWith("Epistola could not make Policy.PolicySchedule: "), message);
        assertTrue(message.contains(JOB) && message.endsWith("No font"), message);
    }

    @Test
    void explainsWhatEpistolaRefuses() {
        refusalStatus = 404;
        refusal = "{\"title\": \"Not Found\", \"status\": 404, \"detail\": \"No such catalog\"}";
        assertEquals("Epistola answered 404: Not Found. No such catalog", failure());
        refusal = "{\"title\": \"Not Found\", \"status\": 404}";
        assertEquals("Epistola answered 404: Not Found", failure());
        refusalStatus = 502;
        refusal = "<html>";
        assertEquals("Epistola answered 502: no explanation given", failure());
    }

    @Test
    void saysWhenEpistolaCannotBeReached() {
        server.stop(0);
        assertEquals("Epistola cannot be reached.", failure());
    }

    @Test
    void stopsWhenTheAppStops() {
        Thread.currentThread().interrupt();
        assertEquals("Waiting for Epistola was interrupted.", failure());
        assertTrue(Thread.interrupted(), "the app must still see that it was interrupted");
    }

    @Test
    void stopsWaitingAfterAWhile() {
        statuses = List.of("pending");
        assertEquals(
                "Epistola did not finish Policy.PolicySchedule within 1 seconds.",
                assertThrows(EpistolaException.class, () -> generate(Duration.ofSeconds(1)))
                        .getMessage());
    }

    private static final Catalog CATALOG = new Catalog("r", "n", "c");

    @Test
    void readsTheFieldsOfTheNewestRelease() {
        EpistolaDocuments epistola = epistola(Duration.ofSeconds(1));
        assertEquals(List.of(new Template(CATALOG, "letter", "A letter", null)), epistola.templates());
        assertEquals("city", epistola.fields(CATALOG, "letter").getFirst().path());
        templates = releases("{\"version\": null, \"releaseId\": \"draft1\"}");
        assertEquals("city", epistola.fields(CATALOG, "letter").getFirst().path());
        var gone = assertThrows(EpistolaException.class, () -> epistola.fields(CATALOG, "other"));
        assertEquals("Epistola has no template other in the catalog c any more.", gone.getMessage());
    }

    private static final String WAITING =
            "awaiting-input\", \"interactive\": {\"url\": \"https://epistola.example/form/1\"}, \"x\": \"";

    @Test
    void letsAPersonCompleteADocument() {
        statuses = List.of(WAITING, "pending", "completed");
        EpistolaDocuments epistola = epistola(Duration.ofSeconds(1));
        UUID request = epistola.start(
                CATALOG, "letter", "A letter", Map.of("city", "Utrecht"), "nl_NL", "https://app.example/p/policy");
        assertEquals(1, requests.size(), "the app keeps the request before anything else can fail");
        String body = requests.getFirst().body();
        for (String part : List.of(
                "\"trigger\":\"always\"",
                "\"locale\":\"nl-NL\"",
                "\"returnUrl\":\"https://app.example/p/policy\"",
                "\"city\":\"Utrecht\"")) {
            assertTrue(body.contains(part), part + " is not in " + body);
        }
        Progress started = epistola.progress(request);
        assertEquals(State.WAITING, started.state());
        assertEquals(URI.create("https://epistola.example/form/1"), started.form());

        assertEquals(State.BUSY, epistola.progress(request).state());
        assertEquals(State.DONE, epistola.progress(request).state());
        Pdf pdf = epistola.download(request);
        assertArrayEquals(PDF, pdf.content());
        epistola.forget(pdf);
        assertEquals("DELETE /documents/" + DOCUMENT, requests.getLast().line());
    }

    @Test
    void knowsWhetherAPageOfTheAppMayShowTheForm() {
        EpistolaDocuments epistola = epistola(Duration.ofSeconds(1));
        pong = pong(", \"formEmbedOrigins\": [\"https://other.example\", \"https://app.example\"]");
        assertEquals(FormInPage.ALLOWED, epistola.formInPage("https://app.example"));
        assertEquals(FormInPage.NOT_ALLOWED, epistola.formInPage("https://app.example:8443"));
        assertEquals(FormInPage.NOT_ALLOWED, epistola.formInPage("https://app.example.evil.test"));
        pong = pong(", \"formEmbedOrigins\": []");
        assertEquals(FormInPage.NOT_ALLOWED, epistola.formInPage("https://app.example"));
        pong = pong("");
        assertEquals(FormInPage.NOT_SUPPORTED, epistola.formInPage("https://app.example"));
        pong = "{\"status\": \"ok\"}";
        assertEquals(FormInPage.NOT_SUPPORTED, epistola.formInPage("https://app.example"));
        pong = null;
        assertThrows(EpistolaException.class, () -> epistola.formInPage("https://app.example"));
    }

    /** An employee waits for this answer, and can do without it. */
    @Test
    void doesNotWaitLongForAdvice() {
        pong = "silence";
        EpistolaDocuments epistola = epistola(Duration.ofSeconds(60));
        assertTimeoutPreemptively(
                Duration.ofSeconds(15),
                () -> assertThrows(EpistolaException.class, () -> epistola.formInPage("https://app.example")));
    }

    private static String pong(String more) {
        return "{\"status\": \"ok\", \"details\": {\"serverVersion\": \"2.3.0\", \"apiVersion\": \"2.2.0\", "
                + "\"features\": [\"interactive-generation\", \"time-travel\"]" + more + "}}";
    }

    /** Epistola closes a form some time after it expired, and gives no address in between. */
    @Test
    void hasNoAddressForAFormThatIsClosed() {
        for (String interactive : List.of("", "\", \"interactive\": {\"url\": null}, \"x\": \"")) {
            statuses = List.of("awaiting-input" + interactive);
            Progress progress = epistola(Duration.ofSeconds(1)).progress(UUID.fromString(JOB));
            assertEquals(State.WAITING, progress.state());
            assertNull(progress.form());
        }
    }

    @Test
    void saysHowADocumentEnded() {
        UUID job = UUID.fromString(JOB);
        statuses = List.of("cancelled");
        assertEquals(
                State.CANCELLED, epistola(Duration.ofSeconds(1)).progress(job).state());
        statuses = List.of("failed\", \"errorMessage\": \"No font");
        Progress failed = epistola(Duration.ofSeconds(1)).progress(job);
        assertEquals(State.FAILED, failed.state());
        assertEquals("No font", failed.problem());
    }

    @Test
    void givesUpOnADocumentThatEpistolaLost() {
        refusalStatus = 404;
        refusal = "{\"type\": \"https://epistola.app/errors/not-found\", \"title\": \"Not Found\", \"status\": 404}";
        EpistolaDocuments.Progress progress = epistola(Duration.ofSeconds(1)).progress(UUID.fromString(JOB));
        assertEquals(EpistolaDocuments.State.FAILED, progress.state());
        assertEquals("Epistola no longer has this document.", progress.problem());
    }

    @Test
    void asksAgainLaterWhenSomethingElseIsWrong() {
        refusalStatus = 404;
        refusal = "{\"title\": \"Not Found\", \"status\": 404}"; // Of a proxy, or a wrong address.
        assertThrows(
                EpistolaException.class, () -> epistola(Duration.ofSeconds(1)).progress(UUID.fromString(JOB)));
        refusalStatus = 503;
        assertThrows(
                EpistolaException.class, () -> epistola(Duration.ofSeconds(1)).progress(UUID.fromString(JOB)));
    }
}
