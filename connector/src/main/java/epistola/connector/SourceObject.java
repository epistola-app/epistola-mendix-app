package epistola.connector;

import java.util.List;

/**
 * An object in the Mendix app. The connector reads the app through this interface only, so it has no Mendix classes
 * and can be tested without a Mendix runtime.
 */
public interface SourceObject {

    /** Whether the object is of this entity or of a specialization of it. */
    boolean isA(String entity);

    /**
     * The value of an attribute, or null when it is empty. Numbers are {@link Number}, dates {@link java.util.Date} or
     * {@link java.time.Instant}, and an enumeration gives the name of its value.
     */
    Object attribute(String qualifiedName);

    /**
     * Whether a date is shown in the time zone of the user. Mendix calls that localized. Other dates, such as a date of
     * birth, are the same for everybody, and are stored in UTC.
     */
    boolean isLocalized(String qualifiedName);

    /** The caption of an enumeration value in a language, such as {@code nl_NL}. */
    String caption(String qualifiedName, String language);

    /**
     * The objects at the other end of an association, whichever side stores it. Between objects of one entity it goes from
     * the side that stores it to the other.
     */
    List<? extends SourceObject> associated(String association, String entity);
}
