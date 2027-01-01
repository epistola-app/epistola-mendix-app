package epistola.connector;

import java.util.List;

/** An entity in the model of the Mendix app. Like {@link SourceObject}, this keeps Mendix' classes out of the connector. */
public interface SourceEntity {

    enum Kind {
        TEXT,
        INTEGER,
        DECIMAL,
        BOOLEAN,
        DATE_TIME,
        ENUMERATION
    }

    record Attribute(String name, Kind kind) {}

    /** @param many whether an object can have more than one at the other end */
    record Association(String name, SourceEntity other, boolean many) {}

    /** The full name, such as {@code Policy.Customer}. */
    String name();

    /** With those of its generalizations; without what may never be in a document, such as passwords. */
    List<Attribute> attributes();

    /**
     * The associations that lead to or from this entity, each once. One between objects of this entity itself, such as an
     * employee and the manager, goes the way of {@link SourceObject#associated}.
     */
    List<Association> associations();
}
