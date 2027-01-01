package policy.test;

import com.mendix.core.Core;
import com.mendix.externalinterface.connector.RequestHandler;
import com.mendix.m2ee.api.IMxRuntimeRequest;
import com.mendix.m2ee.api.IMxRuntimeResponse;
import com.mendix.systemwideinterfaces.core.IContext;
import com.mendix.systemwideinterfaces.core.IMendixObject;
import com.mendix.systemwideinterfaces.core.ISession;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Runs a microflow of the test app and answers with the file that it makes, so that the tests can run outside the app:
 * {@code GET /test/Epistola_PolicySchedule?user=nl_NL,Asia/Tokyo&language=en_US}. Only for the test app: it asks for no
 * password.
 */
public final class TestEndpoint extends RequestHandler {

    // One per user, because Mendix allows only a few sessions without a licence.
    private static final Map<String, ISession> SESSIONS = new HashMap<>();

    @Override
    protected void processRequest(IMxRuntimeRequest request, IMxRuntimeResponse response, String microflow)
            throws Exception {
        if (microflow.equals("signOut")) {
            signOut();
            return;
        }
        if (microflow.equals("ready")) {
            response.setStatus(isBusy() ? 503 : 200);
            return;
        }
        if (microflow.equals("speak")) {
            speak(request.getParameter("user"), request.getParameter("language"));
            return;
        }
        IContext context = contextOf(request.getParameter("user"));
        context.startTransaction();
        try {
            String language = request.getParameter("language");
            IMendixObject file = Core.microflowCall("Policy." + microflow)
                    .withParam("Language", language == null ? "" : language)
                    .execute(context);
            IContext system = Core.createSystemContext(); // The test users have no rights in the app.
            response.addHeader("X-File-Name", file.getValue(system, "Name"));
            response.addHeader("X-Object-State", file.getState().name());
            response.setContentType("application/pdf");
            try (InputStream content = Core.getFileDocumentContent(system, file)) {
                content.transferTo(response.getOutputStream());
            }
        } catch (Exception e) {
            Throwable cause = e;
            while (cause.getCause() != null) {
                cause = cause.getCause();
            }
            response.setStatus(500);
            response.setContentType("text/plain; charset=utf-8");
            response.getOutputStream().write(String.valueOf(cause).getBytes(StandardCharsets.UTF_8));
        } finally {
            context.rollbackTransaction(); // The policies of a test are not for who looks at the app.
        }
    }

    /** The policies that are there from the start get their letters in the background. */
    private static boolean isBusy() throws Exception {
        return !Core.createXPathQuery("//System.QueuedTask[QueueName='Policy.WelcomeLetters']")
                .setAmount(1)
                .execute(Core.createSystemContext())
                .isEmpty();
    }

    /** Gives somebody another language, as the language selector does. */
    private static void speak(String user, String language) throws Exception {
        IContext system = Core.createSystemContext();
        IMendixObject account = find(system, "System.User", "Name", user);
        account.setValue(
                system,
                "System.User_Language",
                find(system, "System.Language", "Code", language).getId());
        Core.commit(system, account);
    }

    /** Makes room for people who sign in. */
    private static synchronized void signOut() {
        SESSIONS.values().forEach(Core::logout);
        SESSIONS.clear();
    }

    /** The context of a user with a language and a time zone, such as {@code nl_NL,Asia/Tokyo}; it is made if needed. */
    private static synchronized IContext contextOf(String user) throws Exception {
        IContext system = Core.createSystemContext();
        if (user == null) {
            return system;
        }
        ISession session = SESSIONS.get(user);
        if (session == null) {
            if (find(system, "System.User", "Name", user) == null) {
                create(system, user);
            }
            session = Core.initializeSession(Core.getUser(system, user), null);
            SESSIONS.put(user, session);
        }
        return session.createContext();
    }

    private static void create(IContext system, String user) throws Exception {
        String[] settings = user.split(",");
        IMendixObject created = Core.instantiate(system, "System.User");
        created.setValue(system, "Name", user);
        created.setValue(system, "Password", "Not-Used-Anywhere-1!");
        created.setValue(
                system,
                "System.User_Language",
                find(system, "System.Language", "Code", settings[0]).getId());
        created.setValue(
                system,
                "System.User_TimeZone",
                find(system, "System.TimeZone", "Code", settings[1]).getId());
        Core.commit(system, created);
    }

    private static IMendixObject find(IContext context, String entity, String attribute, String value) {
        List<IMendixObject> found = Core.createXPathQuery("//" + entity + "[" + attribute + "=$value]")
                .setVariable("value", value)
                .execute(context);
        return found.isEmpty() ? null : found.getFirst();
    }
}
