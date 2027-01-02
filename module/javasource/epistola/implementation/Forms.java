package epistola.implementation;

import com.mendix.core.Core;
import com.mendix.logging.ILogNode;
import com.mendix.systemwideinterfaces.core.IContext;
import epistola.connector.EpistolaException;
import epistola.proxies.FormCheck;
import epistola.proxies.FormPlace;
import epistola.proxies.constants.Constants;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Where employees complete a letter: in a pop-up of the app, or on a page of Epistola. */
public final class Forms {

    private static final ILogNode LOG = Core.getLogger("Epistola");

    private static final Pattern ORIGIN = Pattern.compile("(https?)://([^/?#]+).*", Pattern.DOTALL);
    private static final Pattern THIS_COMPUTER = Pattern.compile("(localhost|127\\.0\\.0\\.1)(:\\d+)?");

    /** What the log says already: the same for every letter would hide the rest. */
    private static FormPlace logged;

    private Forms() {}

    /**
     * Asks Epistola every time, so that a letter opens in a pop-up as soon as somebody allows it there.
     *
     * @param page address of the page that the user is on
     */
    public static FormCheck check(IContext context, String page) {
        Matcher address = ORIGIN.matcher(page == null ? "" : page);
        if (!address.matches()) {
            throw new IllegalArgumentException("This is not the address of a page: " + page);
        }
        String host = address.group(2).toLowerCase(Locale.ROOT);
        FormCheck check = new FormCheck(context);
        check.setAddress(address.group(1) + "://" + host);
        check.setPlace(place(check.getAddress(), host));
        log(check);
        return check;
    }

    private static FormPlace place(String origin, String host) {
        if (!Constants.getFormInPopup()) {
            return FormPlace.Page;
        }
        if (origin.startsWith("http:") && !THIS_COMPUTER.matcher(host).matches()) {
            return FormPlace.NoHttps;
        }
        try {
            return switch (Connection.epistola().formInPage(origin)) {
                case ALLOWED -> FormPlace.Popup;
                case NOT_ALLOWED -> FormPlace.NotAllowed;
                case NOT_SUPPORTED -> FormPlace.NotSupported;
            };
        } catch (EpistolaException | IllegalStateException e) {
            LOG.warn("Epistola could not say whether its form may be in a pop-up, so it opens as a page.", e);
            return FormPlace.Unknown;
        }
    }

    private static synchronized void log(FormCheck check) {
        FormPlace place = check.getPlace();
        if (place == logged) {
            return;
        }
        logged = place;
        String reason =
                switch (place) {
                    case NotAllowed ->
                        "Epistola does not allow it. Add " + check.getAddress()
                                + " to the form embedding addresses of the application that the API key belongs to,"
                                + " and make sure that Epistola's own public address is https.";
                    case NotSupported -> "this version of Epistola cannot do that yet.";
                    case NoHttps -> "the app is on " + check.getAddress() + ", and browsers need https for it.";
                    default -> null;
                };
        if (reason != null) {
            LOG.warn("Epistola.FormInPopup is on, but letters open as a page: " + reason);
        }
    }
}
