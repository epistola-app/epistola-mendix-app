package epistola.implementation;

import com.mendix.core.Core;
import com.mendix.systemwideinterfaces.core.IContext;
import com.mendix.systemwideinterfaces.core.IMendixObject;
import epistola.connector.DataAssembler;
import epistola.connector.DocumentMapping;
import epistola.connector.EpistolaDocuments;
import epistola.connector.EpistolaDocuments.Catalog;
import epistola.proxies.constants.Constants;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.TimeZone;

/** Makes one document: read the mapping, collect the data in the app, ask Epistola for the PDF, store it. */
public final class DocumentGenerator {

    /** One for the app, because it holds the connections. Constants only change when the app restarts. */
    private static EpistolaDocuments epistola;

    private final IContext context;

    public DocumentGenerator(IContext context) {
        this.context = context;
    }

    /**
     * @param document the qualified name of the old Document Template, such as {@code Sales.Invoice}
     * @param objects the objects that the document is about; each goes to the part of the document for its entity
     * @param target the file document that gets the PDF; it is committed
     * @param language a language code such as {@code nl_NL}; empty for the language of the user
     */
    public void generate(String document, List<IMendixObject> objects, IMendixObject target, String language)
            throws IOException {
        if (target == null) {
            throw new IllegalArgumentException("The parameter Target is empty: create a file document first.");
        }
        DocumentMapping mapping = mapping(document);
        String printIn = isBlank(language) ? Core.getLanguage(context).getCode() : language;
        List<MendixObject> inputs = objects.stream()
                .map(object -> new MendixObject(context, object))
                .toList();

        Map<String, Object> data = new DataAssembler(mapping, inputs, printIn, timeZone()).assemble();
        byte[] pdf = epistola().generate(catalog(), mapping, printIn, data);
        Core.storeFileDocumentContent(context, target, fileName(target, document), new ByteArrayInputStream(pdf));
    }

    private static DocumentMapping mapping(String document) throws IOException {
        // The name comes from a microflow. It must not lead to a file outside the folder.
        if (document == null || !document.matches("\\w+\\.\\w+")) {
            throw new IllegalArgumentException(
                    "The parameter Document must be the full name of a Document Template, such as Sales.Invoice; it is: "
                            + document);
        }
        Path file = Core.getConfiguration().getResourcesPath().toPath().resolve("epistola").resolve(document + ".json");
        if (!Files.exists(file)) {
            throw new IllegalArgumentException("There is no mapping for " + document
                    + ". Convert the app, and put the result in resources/epistola/" + document + ".json.");
        }
        try (InputStream source = Files.newInputStream(file)) {
            return DocumentMapping.read(source);
        }
    }

    /** The time zone in which the user sees dates in the app; for work without a user, that of the server. */
    private ZoneId timeZone() {
        TimeZone zone = context.getSession() == null ? null : context.getSession().getTimeZone();
        return zone == null ? ZoneId.systemDefault() : zone.toZoneId();
    }

    private static synchronized EpistolaDocuments epistola() {
        if (epistola == null) {
            epistola = new EpistolaDocuments(
                    URI.create(required("Url", Constants.getUrl())),
                    required("Tenant", Constants.getTenant()),
                    required("ApiKey", Constants.getApiKey()),
                    Duration.ofSeconds(Constants.getTimeoutInSeconds()));
        }
        return epistola;
    }

    private static Catalog catalog() {
        return new Catalog(
                isBlank(Constants.getRegistry()) ? null : Constants.getRegistry(),
                required("Namespace", Constants.getNamespace()),
                required("Catalog", Constants.getCatalog()));
    }

    private static String required(String constant, String value) {
        if (isBlank(value)) {
            throw new IllegalStateException("The constant Epistola." + constant + " has no value in this environment.");
        }
        return value.strip();
    }

    private String fileName(IMendixObject target, String document) {
        String name = target.getValue(context, "Name");
        return isBlank(name) ? document.substring(document.indexOf('.') + 1) + ".pdf" : name;
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
