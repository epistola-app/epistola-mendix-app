package epistola.implementation;

import static epistola.implementation.Connection.epistola;
import static epistola.implementation.Connection.forget;
import static epistola.implementation.Connection.isBlank;
import static epistola.implementation.Connection.required;

import com.mendix.core.Core;
import com.mendix.core.CoreException;
import com.mendix.systemwideinterfaces.core.IContext;
import com.mendix.systemwideinterfaces.core.IMendixObject;
import epistola.connector.DataAssembler;
import epistola.connector.DocumentMapping;
import epistola.connector.EpistolaDocuments.Catalog;
import epistola.connector.EpistolaDocuments.Pdf;
import epistola.proxies.Document;
import epistola.proxies.DocumentStatus;
import epistola.proxies.Letter;
import epistola.proxies.constants.Constants;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.TimeZone;

/** Makes one document: read the mapping, collect the data in the app, ask Epistola for the PDF, store it. */
public final class DocumentGenerator {

    private final IContext context;

    public DocumentGenerator(IContext context) {
        this.context = context;
    }

    /**
     * @param document the qualified name of the old Document Template, such as {@code Sales.Invoice}, or the key of a
     *     letter, such as {@code welcome-letter}
     * @param objects the objects that the document is about; each goes to the part of the document for its entity
     * @param target the file document that gets the PDF; it is committed
     * @param language a language code such as {@code nl_NL}; empty for the language of the user
     */
    public void generate(String document, List<IMendixObject> objects, IMendixObject target, String language)
            throws IOException, CoreException {
        if (target == null) {
            throw new IllegalArgumentException("The parameter Target is empty: create a file document first.");
        }
        String printIn = isBlank(language) ? Core.getLanguage(context).getCode() : language;
        if (document != null && !document.contains(".")) {
            letter(document, objects, target, printIn);
            return;
        }
        DocumentMapping mapping = mapping(document);
        List<MendixObject> inputs = objects.stream()
                .map(object -> new MendixObject(context, object))
                .toList();

        Map<String, Object> data = new DataAssembler(mapping, inputs, printIn, timeZone(context)).assemble();
        Pdf pdf = epistola().generate(catalog(), mapping, printIn, data);
        Core.storeFileDocumentContent(
                context,
                target,
                fileName(target, document.substring(document.indexOf('.') + 1)),
                new ByteArrayInputStream(pdf.content()));
        forget(pdf);
    }

    /** A letter of an administrator, which may also be one that employees cannot choose. */
    private void letter(String key, List<IMendixObject> objects, IMendixObject target, String language)
            throws CoreException {
        Letters letters = new Letters(context);
        Letter letter = letters.byKey(key);
        IMendixObject subject = letters.subject(letter, objects);
        if (subject == null) {
            throw new IllegalArgumentException("The letter " + key + " needs an object that it is about.");
        }
        Map<String, Object> data = letters.data(letter, subject, language, timeZone(context));
        Pdf pdf = epistola().generate(Letters.catalog(letter), letter.getTemplate(), data);
        if (target.isInstanceOf(Document.entityName)) {
            Document document = Document.initialize(context, target);
            document.setLetterName(letter.getName());
            document.setStatus(DocumentStatus.Done);
        }
        Core.storeFileDocumentContent(
                context, target, fileName(target, letter.getName()), new ByteArrayInputStream(pdf.content()));
        forget(pdf);
    }

    private static DocumentMapping mapping(String document) throws IOException {
        // The name comes from a microflow. It must not lead to a file outside the folder.
        if (document == null || !document.matches("\\w+\\.\\w+")) {
            throw new IllegalArgumentException(
                    "The parameter Document must be the full name of a Document Template, such as Sales.Invoice; it"
                            + " is: "
                            + document);
        }
        Path file = Core.getConfiguration()
                .getResourcesPath()
                .toPath()
                .resolve("epistola")
                .resolve(document + ".json");
        if (!Files.exists(file)) {
            throw new IllegalArgumentException("There is no mapping for " + document
                    + ". Convert the app, and put the result in resources/epistola/" + document + ".json.");
        }
        try (InputStream source = Files.newInputStream(file)) {
            return DocumentMapping.read(source);
        }
    }

    /** The time zone in which the user sees dates in the app; for work without a user, that of the server. */
    static ZoneId timeZone(IContext context) {
        TimeZone zone =
                context.getSession() == null ? null : context.getSession().getTimeZone();
        return zone == null ? ZoneId.systemDefault() : zone.toZoneId();
    }

    private static Catalog catalog() {
        return new Catalog(
                isBlank(Constants.getRegistry()) ? null : Constants.getRegistry(),
                required("Namespace", Constants.getNamespace()),
                required("Catalog", Constants.getCatalog()));
    }

    /** A name that every computer accepts. */
    static String fileName(String title) {
        return title.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]+", " ").strip() + ".pdf";
    }

    private String fileName(IMendixObject target, String title) {
        String name = target.getValue(context, "Name");
        return isBlank(name) ? fileName(title) : name;
    }
}
