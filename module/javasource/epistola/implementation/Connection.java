package epistola.implementation;

import com.mendix.core.Core;
import com.mendix.logging.ILogNode;
import epistola.connector.EpistolaDocuments;
import epistola.connector.EpistolaDocuments.Pdf;
import epistola.connector.EpistolaException;
import epistola.proxies.constants.Constants;
import java.net.URI;
import java.time.Duration;

/** The Epistola that the constants of the module name. */
final class Connection {

    private static final ILogNode LOG = Core.getLogger("Epistola");

    /** One for the app, because it holds the connections. Constants only change when the app restarts. */
    private static EpistolaDocuments epistola;

    private Connection() {}

    static synchronized EpistolaDocuments epistola() {
        if (epistola == null) {
            epistola = new EpistolaDocuments(
                    URI.create(required("Url", Constants.getUrl())),
                    required("Tenant", Constants.getTenant()),
                    required("ApiKey", Constants.getApiKey()),
                    Duration.ofSeconds(Constants.getTimeoutInSeconds()));
        }
        return epistola;
    }

    /** Deletes a PDF in Epistola that the app has stored. When that fails, the app still has its PDF, and that is what counts. */
    static void forget(Pdf pdf) {
        try {
            epistola().forget(pdf);
        } catch (EpistolaException e) {
            LOG.warn("Epistola still has a copy of a document that is stored in the app.", e);
        }
    }

    static String required(String constant, String value) {
        if (isBlank(value)) {
            throw new IllegalStateException("The constant Epistola." + constant + " has no value in this environment.");
        }
        return value.strip();
    }

    static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
