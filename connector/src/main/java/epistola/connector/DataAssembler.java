package epistola.connector;

import epistola.connector.DocumentMapping.AttributeMapping;
import epistola.connector.DocumentMapping.ObjectMapping;
import epistola.connector.DocumentMapping.Source;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Collects the data of one document from the app, following its mapping. */
public final class DataAssembler {

    private final DocumentMapping mapping;
    private final List<? extends SourceObject> inputs;
    private final String language;
    private final ZoneId zone;

    /**
     * @param inputs the objects that the microflow passes
     * @param zone the time zone of the user or the app, in which Mendix would print dates
     */
    public DataAssembler(DocumentMapping mapping, List<? extends SourceObject> inputs, String language, ZoneId zone) {
        this.mapping = mapping;
        this.inputs = inputs;
        this.language = mapping.language(language);
        this.zone = zone;
    }

    public Map<String, Object> assemble() {
        return objects(mapping.objects(), null);
    }

    private Map<String, Object> objects(List<ObjectMapping> mappings, SourceObject parent) {
        Map<String, Object> result = new LinkedHashMap<>();
        for (ObjectMapping child : mappings) {
            List<? extends SourceObject> found = find(child, parent);
            if (child.list()) {
                List<Object> items = new ArrayList<>(found.size());
                for (SourceObject item : found) {
                    items.add(object(child, item));
                }
                result.put(child.field(), items);
            } else if (found.size() == 1) {
                result.put(child.field(), object(child, found.getFirst()));
            } else if (found.size() > 1) {
                throw new IllegalArgumentException("Document " + mapping.document() + " needs one " + child.entity()
                        + ", but got " + found.size() + ".");
            }
        }
        return result;
    }

    private List<? extends SourceObject> find(ObjectMapping child, SourceObject parent) {
        if (child.source() == Source.ASSOCIATION) {
            return parent.associated(child.association(), child.entity());
        }
        List<? extends SourceObject> found =
                inputs.stream().filter(input -> input.isA(child.entity())).toList();
        if (found.isEmpty() && !child.list()) {
            throw new IllegalArgumentException(
                    "Document " + mapping.document() + " needs an object of " + child.entity() + ".");
        }
        return found;
    }

    private Map<String, Object> object(ObjectMapping child, SourceObject source) {
        Map<String, Object> result = new LinkedHashMap<>();
        for (AttributeMapping attribute : child.attributes()) {
            Object value = value(attribute, source);
            if (value != null) { // An empty attribute is left out; Epistola prints nothing for it, like Mendix.
                result.put(attribute.field(), value);
            }
        }
        result.putAll(objects(child.objects(), source));
        return result;
    }

    private Object value(AttributeMapping attribute, SourceObject source) {
        Object value = source.attribute(attribute.attribute());
        if (value == null) {
            return null;
        }
        return switch (attribute.type()) {
            case TEXT -> value.toString();
            case INTEGER, DECIMAL, BOOLEAN -> value;
            case ENUMERATION -> source.caption(attribute.attribute(), language);
            case DATE_TIME -> localTime(source, attribute.attribute(), zone);
            case HTML -> RichText.fromHtml(value.toString());
        };
    }

    /**
     * Epistola prints a time with an offset in its own time zone, which can shift the date by a day. A time without an
     * offset is printed as it is, so the date is the one that the user sees in the app.
     */
    static String localTime(SourceObject source, String attribute, ZoneId user) {
        Object value = source.attribute(attribute);
        ZoneId zone = source.isLocalized(attribute) ? user : ZoneOffset.UTC;
        Instant instant = value instanceof Date date ? date.toInstant() : (Instant) value;
        return DateTimeFormatter.ISO_LOCAL_DATE_TIME.format(
                LocalDateTime.ofInstant(instant, zone).truncatedTo(ChronoUnit.SECONDS));
    }
}
