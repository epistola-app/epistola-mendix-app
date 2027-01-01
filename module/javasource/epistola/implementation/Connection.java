package epistola.implementation;

import epistola.connector.EpistolaDocuments;
import epistola.proxies.constants.Constants;
import java.net.URI;
import java.time.Duration;

/** The Epistola that the constants of the module name. */
final class Connection {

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
