package epistola.connector;

/** Epistola refused a request, could not make a document, or did not answer in time. */
public class EpistolaException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public EpistolaException(String message) {
        super(message);
    }

    public EpistolaException(String message, Throwable cause) {
        super(message, cause);
    }
}
