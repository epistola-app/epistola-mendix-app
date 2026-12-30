package epistola.connector;

import app.epistola.client.java.ApiException;
import app.epistola.client.java.EpistolaClient;
import app.epistola.client.java.api.GenerationApi;
import app.epistola.client.java.error.ProblemDetailException;
import app.epistola.client.java.generate.DocumentGenerationException;
import app.epistola.client.java.generate.DocumentGenerator;
import app.epistola.client.java.generate.GeneratedDocument;
import app.epistola.client.java.identity.ClientIdentity;
import app.epistola.client.java.model.GenerateDocumentRequest;
import java.net.URI;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;

/**
 * Has Epistola make the PDFs of an app. The official client does the talking (ADR 0009); this says what a developer of
 * the app can do when it fails. Make one and keep it: it holds the connections.
 */
public final class EpistolaDocuments {

    /** Of the module; the client adds the version of the contract. */
    private static final String VERSION = "0.1.0";

    /** The catalog that holds the converted templates. A null registry is the default of the server. */
    public record Catalog(String registry, String namespace, String key) {}

    private final GenerationApi generation;
    private final DocumentGenerator generator;
    private final String tenant;
    private final Duration patience;

    /** @param patience how long to wait for one document */
    public EpistolaDocuments(URI url, String tenant, String apiKey, Duration patience) {
        this.generation = EpistolaClient.builder()
                .baseUri(url.toString().replaceAll("/+$", "") + "/api")
                .apiKey(apiKey)
                .identity(ClientIdentity.builder()
                        .product("epistola-mendix", VERSION)
                        .build())
                .build()
                .api(GenerationApi::new);
        this.generator = new DocumentGenerator(generation, patience);
        this.tenant = tenant;
        this.patience = patience;
    }

    /** Makes a PDF, and deletes it in Epistola once the app has it. */
    public byte[] generate(Catalog catalog, DocumentMapping mapping, String language, Map<String, Object> data) {
        GenerateDocumentRequest request = new GenerateDocumentRequest()
                .registry(catalog.registry())
                .namespace(catalog.namespace())
                .catalogKey(catalog.key())
                .templateKey(mapping.template())
                .variantKey(mapping.variants().get(mapping.language(language)))
                .correlationId("mendix-" + UUID.randomUUID())
                .data(data);
        try {
            GeneratedDocument document = generator.generate(tenant, request);
            generation.deleteDocument(tenant, document.documentId());
            return document.content();
        } catch (ApiException e) {
            throw refused(e);
        } catch (DocumentGenerationException e) {
            throw notMade(mapping.document(), e);
        }
    }

    private EpistolaException notMade(String document, DocumentGenerationException e) {
        if (e.getCause() instanceof ApiException refusal) {
            return refused(refusal);
        }
        if (e.getCause() instanceof InterruptedException) {
            return interrupted(e);
        }
        return e.getStatus() == null
                ? new EpistolaException(
                        "Epistola did not finish " + document + " within " + patience.toSeconds() + " seconds.", e)
                : new EpistolaException("Epistola could not make " + document + ": " + e.getMessage(), e);
    }

    private static EpistolaException refused(ApiException e) {
        if (e.getCause() instanceof InterruptedException) {
            return interrupted(e);
        }
        if (e.getCode() == 0) {
            return new EpistolaException("Epistola cannot be reached.", e);
        }
        String reason = "no explanation given";
        if (e instanceof ProblemDetailException problem) {
            reason = problem.getTitle() + (problem.getDetail() == null ? "" : ". " + problem.getDetail());
        }
        return new EpistolaException("Epistola answered " + e.getCode() + ": " + reason, e);
    }

    private static EpistolaException interrupted(RuntimeException e) {
        return new EpistolaException("Waiting for Epistola was interrupted.", e);
    }
}
