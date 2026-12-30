package epistola.connector;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.util.LinkedHashMap;
import java.util.List;

/**
 * Where the data of a document comes from. The converter writes one per old Document Template; it stays with the app
 * under {@code resources/epistola/}.
 */
public record DocumentMapping(
        int formatVersion,
        String document,
        String template,
        LinkedHashMap<String, String> variants,
        List<ObjectMapping> objects) {

    private static final int SUPPORTED = 1;
    private static final ObjectMapper JSON =
            new ObjectMapper().disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES);

    public record ObjectMapping(
            String field,
            String entity,
            boolean list,
            Source source,
            String association,
            List<AttributeMapping> attributes,
            List<ObjectMapping> objects) {}

    public record AttributeMapping(String field, String attribute, FieldType type) {}

    public enum Source {
        @JsonProperty("input")
        INPUT,
        @JsonProperty("association")
        ASSOCIATION
    }

    public enum FieldType {
        @JsonProperty("text")
        TEXT,
        @JsonProperty("integer")
        INTEGER,
        @JsonProperty("decimal")
        DECIMAL,
        @JsonProperty("boolean")
        BOOLEAN,
        @JsonProperty("dateTime")
        DATE_TIME,
        @JsonProperty("enumeration")
        ENUMERATION,
        @JsonProperty("html")
        HTML
    }

    public static DocumentMapping read(InputStream source) throws IOException {
        DocumentMapping mapping = JSON.readValue(source, DocumentMapping.class);
        if (mapping.formatVersion() != SUPPORTED) {
            throw new IOException("Mapping of " + mapping.document() + " has format " + mapping.formatVersion()
                    + "; this module reads format " + SUPPORTED + ". Update the module or convert the app again.");
        }
        return mapping;
    }

    /** The language the document is made in: the one asked for, else the default. */
    public String language(String requested) {
        return requested != null && variants.containsKey(requested)
                ? requested
                : variants.firstEntry().getKey();
    }
}
