package epistola.connector;

import app.epistola.client.java.ApiException;
import app.epistola.client.java.EpistolaClient;
import app.epistola.client.java.api.CatalogsApi;
import app.epistola.client.java.api.GenerationApi;
import app.epistola.client.java.api.SystemApi;
import app.epistola.client.java.api.TemplatesApi;
import app.epistola.client.java.error.ProblemDetailException;
import app.epistola.client.java.generate.DocumentGenerationException;
import app.epistola.client.java.generate.DocumentGenerator;
import app.epistola.client.java.generate.GeneratedDocument;
import app.epistola.client.java.identity.ClientIdentity;
import app.epistola.client.java.model.CatalogDto;
import app.epistola.client.java.model.CatalogTemplateDto;
import app.epistola.client.java.model.CatalogTemplateRelease;
import app.epistola.client.java.model.DocumentGenerationItemDto;
import app.epistola.client.java.model.DocumentGenerationJobDto;
import app.epistola.client.java.model.GenerateDocumentRequest;
import app.epistola.client.java.model.InteractiveGenerationRequest;
import app.epistola.client.java.model.InteractiveGenerationTrigger;
import app.epistola.client.java.model.PingRequest;
import app.epistola.client.java.model.PongDetailsDto;
import epistola.connector.DataContract.Field;
import java.net.URI;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;

/**
 * Has Epistola make the PDFs of an app, and asks it which templates there are. The official client does the talking (ADR 0009); this says what a developer of
 * the app can do when it fails. Make one and keep it: it holds the connections.
 */
public final class EpistolaDocuments {

    /** Of the module; the client adds the version of the contract. */
    private static final String VERSION = "0.1.0";

    /** The catalog that holds the converted templates. A null registry is the default of the server. */
    public record Catalog(String registry, String namespace, String key) {}

    /** How long a letter waits for the answer whether its form may be in a page of the app. Without one it opens as a page. */
    private static final Duration PATIENCE_FOR_ADVICE = Duration.ofSeconds(5);

    /** The most that Epistola gives at once. */
    private static final int PAGE = 100;

    /** @param description what the author of the template wrote about it; may be null */
    public record Template(Catalog catalog, String key, String name, String description) {}

    /** How far a document is that a person completes in Epistola's form. */
    public enum State {
        WAITING,
        BUSY,
        DONE,
        CANCELLED,
        FAILED
    }

    /**
     * @param form where the person completes the document, while it waits for that; it works once, and for minutes. Null
     *     when nobody can any more
     * @param problem why it failed
     */
    public record Progress(UUID request, State state, URI form, String problem) {}

    /** Whether a page of the app may show Epistola's form inside itself. */
    public enum FormInPage {
        ALLOWED,
        /** An administrator of Epistola has not allowed the address of the app, or Epistola itself is not on https. */
        NOT_ALLOWED,
        /** This Epistola is too old for it. */
        NOT_SUPPORTED
    }

    /** A PDF that Epistola still has too, until {@link EpistolaDocuments#forget}. */
    public record Pdf(UUID document, byte[] content) {}

    private final CatalogsApi catalogs;
    private final TemplatesApi templates;
    private final GenerationApi generation;
    private final SystemApi system;
    private final DocumentGenerator generator;
    private final String tenant;
    private final Duration patience;

    /** @param patience how long to wait for one document */
    public EpistolaDocuments(URI url, String tenant, String apiKey, Duration patience) {
        EpistolaClient client = client(url, apiKey).build();
        this.catalogs = client.api(CatalogsApi::new);
        this.templates = client.api(TemplatesApi::new);
        this.generation = client.api(GenerationApi::new);
        this.system =
                client(url, apiKey).readTimeout(PATIENCE_FOR_ADVICE).build().api(SystemApi::new);
        this.generator = new DocumentGenerator(generation, patience);
        this.tenant = tenant;
        this.patience = patience;
    }

    private static EpistolaClient.Builder client(URI url, String apiKey) {
        return EpistolaClient.builder()
                .baseUri(url.toString().replaceAll("/+$", "") + "/api")
                .apiKey(apiKey)
                .identity(ClientIdentity.builder()
                        .product("epistola-mendix", VERSION)
                        .build());
    }

    /** Makes a PDF of an old Document Template. */
    public Pdf generate(Catalog catalog, DocumentMapping mapping, String language, Map<String, Object> data) {
        return generate(
                mapping.document(),
                request(catalog, mapping.template(), data)
                        .variantKey(mapping.variants().get(mapping.language(language))));
    }

    /** Makes a PDF of any template, without asking anybody for anything. */
    public Pdf generate(Catalog catalog, String template, Map<String, Object> data) {
        return generate(template, request(catalog, template, data));
    }

    private Pdf generate(String name, GenerateDocumentRequest request) {
        try {
            GeneratedDocument document = generator.generate(tenant, request);
            return new Pdf(document.documentId(), document.content());
        } catch (ApiException e) {
            throw refused(e);
        } catch (DocumentGenerationException e) {
            throw notMade(name, e);
        }
    }

    private static GenerateDocumentRequest request(Catalog catalog, String template, Map<String, Object> data) {
        return new GenerateDocumentRequest()
                .registry(catalog.registry())
                .namespace(catalog.namespace())
                .catalogKey(catalog.key())
                .templateKey(template)
                .correlationId("mendix-" + UUID.randomUUID())
                .data(data);
    }

    /** All templates that the key may use, of every catalog. */
    public List<Template> templates() {
        return call(() -> {
            List<Template> result = new ArrayList<>();
            for (CatalogDto catalog : allCatalogs()) {
                Catalog place = new Catalog(catalog.getRegistry(), catalog.getNamespace(), catalog.getCatalogKey());
                for (CatalogTemplateDto template : templatesOf(place)) {
                    result.add(new Template(place, template.getKey(), template.getName(), template.getDescription()));
                }
            }
            return List.copyOf(result);
        });
    }

    private List<CatalogDto> allCatalogs() {
        List<CatalogDto> result = new ArrayList<>();
        for (int page = 0; ; page++) {
            List<CatalogDto> found = catalogs.listCatalogs(tenant, page, PAGE).getItems();
            result.addAll(found);
            if (found.size() < PAGE) {
                return result;
            }
        }
    }

    private List<CatalogTemplateDto> templatesOf(Catalog catalog) {
        List<CatalogTemplateDto> result = new ArrayList<>();
        for (int page = 0; ; page++) {
            List<CatalogTemplateDto> found = templates
                    .listCatalogTemplates(
                            tenant, catalog.registry(), catalog.namespace(), catalog.key(), null, null, page, PAGE)
                    .getItems();
            result.addAll(found);
            if (found.size() < PAGE) {
                return result;
            }
        }
    }

    /** What a template asks for, in the release that Epistola makes documents with. */
    public List<Field> fields(Catalog catalog, String template) {
        return call(() -> {
            CatalogTemplateRelease release = templatesOf(catalog).stream()
                    .filter(each -> each.getKey().equals(template))
                    .findFirst()
                    .map(each -> each.getReleases().getFirst())
                    .orElseThrow(() -> new EpistolaException(
                            "Epistola has no template " + template + " in the catalog " + catalog.key() + " any more.",
                            null));
            // A catalog that was never released has only a draft, which has no version yet.
            String version = release.getVersion() == null ? release.getReleaseId() : release.getVersion();
            Object contract = templates
                    .getTemplate(tenant, catalog.registry(), catalog.namespace(), catalog.key(), version, template)
                    .getDataModel();
            return DataContract.fields(asMap(contract));
        });
    }

    @SuppressWarnings("unchecked") // The keys of a JSON object are always text.
    private static Map<String, Object> asMap(Object json) {
        return json instanceof Map<?, ?> map ? (Map<String, Object>) map : Map.of();
    }

    /**
     * Starts a document that a person checks and completes in Epistola's form.
     *
     * @param language of the form, such as {@code nl_NL}
     * @param returnTo where the browser goes afterwards; Epistola must allow that address
     * @return the request; keep it first, and then ask for its {@link #progress}, which has the address of the form
     */
    public UUID start(
            Catalog catalog,
            String template,
            String title,
            Map<String, Object> data,
            String language,
            String returnTo) {
        GenerateDocumentRequest request = request(catalog, template, data)
                .interactive(new InteractiveGenerationRequest()
                        .trigger(InteractiveGenerationTrigger.ALWAYS)
                        .title(title)
                        .locale(language.replace('_', '-'))
                        .returnUrl(returnTo));
        return call(() -> generation.generateDocument(tenant, request).getRequestId());
    }

    /** @param origin of the pages of the app, such as {@code https://app.example}, as a browser writes it */
    public FormInPage formInPage(String origin) {
        PongDetailsDto details = call(() -> system.ping(new PingRequest()).getDetails());
        List<String> allowed = details == null ? null : details.getFormEmbedOrigins();
        if (allowed == null) {
            return FormInPage.NOT_SUPPORTED;
        }
        return allowed.stream().anyMatch(origin::equalsIgnoreCase) ? FormInPage.ALLOWED : FormInPage.NOT_ALLOWED;
    }

    /** How far a document is now. */
    public Progress progress(UUID request) {
        DocumentGenerationJobDto job;
        try {
            job = generation.getGenerationJobStatus(tenant, request);
        } catch (ApiException e) {
            if (isUnknown(e)) { // Asking again does not bring it back.
                return new Progress(request, State.FAILED, null, "Epistola no longer has this document.");
            }
            throw refused(e);
        }
        State state = switch (job.getStatus()) {
            case AWAITING_INPUT -> State.WAITING;
            case COMPLETED -> State.DONE;
            case CANCELLED -> State.CANCELLED;
            case FAILED -> State.FAILED;
            default -> State.BUSY;
        };
        // Without an address when the form is closed, or when another API key started it.
        String address =
                job.getInteractive() == null ? null : job.getInteractive().getUrl();
        URI form = state == State.WAITING && address != null ? URI.create(address) : null;
        return new Progress(request, state, form, state == State.FAILED ? problem(request, job) : null);
    }

    /** Whether Epistola itself says that it does not have this, and not something in between, or a wrong address. */
    private static boolean isUnknown(ApiException e) {
        return e instanceof ProblemDetailException problem && "not-found".equals(problem.getTypeSlug());
    }

    private String problem(UUID request, DocumentGenerationJobDto job) {
        String reason = item(request).getErrorMessage();
        return reason != null ? reason : String.valueOf(job.getErrorMessage());
    }

    private DocumentGenerationItemDto item(UUID request) {
        return call(() -> generation
                .listGenerationJobItems(tenant, request, null, 0, 1)
                .getItems()
                .getFirst());
    }

    /** The PDF of a document that is done. */
    public Pdf download(UUID request) {
        UUID document = item(request).getDocumentId();
        return new Pdf(document, call(() -> generation.downloadDocument(tenant, document)));
    }

    /** Deletes a PDF in Epistola. Only do this once the app has stored it. */
    public void forget(Pdf pdf) {
        call(() -> {
            generation.deleteDocument(tenant, pdf.document());
            return null;
        });
    }

    private static <T> T call(Supplier<T> request) {
        try {
            return request.get();
        } catch (ApiException e) {
            throw refused(e);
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
