package epistola.implementation;

import com.mendix.core.Core;
import com.mendix.core.CoreException;
import com.mendix.logging.ILogNode;
import com.mendix.systemwideinterfaces.core.IContext;
import com.mendix.systemwideinterfaces.core.IMendixObject;
import epistola.connector.EpistolaDocuments;
import epistola.connector.EpistolaDocuments.Progress;
import epistola.connector.EpistolaDocuments.State;
import epistola.connector.EpistolaException;
import epistola.proxies.Document;
import epistola.proxies.DocumentStatus;
import epistola.proxies.Letter;
import java.io.ByteArrayInputStream;
import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Letters that an employee completes in Epistola's form: open it, and fetch the PDF when it is made. */
public final class LetterDocuments {

    private static final ILogNode LOG = Core.getLogger("Epistola");

    /** How long a page waits for what is being made. Longer than Epistola takes to begin, which is five seconds. */
    private static final Duration PATIENCE = Duration.ofSeconds(10);

    private final IContext context;

    public LetterDocuments(IContext context) {
        this.context = context;
    }

    /** @return the address of the form */
    public String start(Letter letter, Document document, String returnTo) throws CoreException {
        if (document.getStatus() != DocumentStatus.Started) {
            throw new IllegalStateException("This document has a letter already.");
        }
        Letters letters = new Letters(context);
        IMendixObject subject = letters.subject(letter, AppModel.subjectsOf(context, document.getMendixObject()));
        if (subject == null || !letter.getOffered()) {
            throw new IllegalArgumentException("This letter is not for this.");
        }
        String language = Core.getLanguage(context).getCode();
        Map<String, Object> data = letters.data(letter, subject, language, DocumentGenerator.timeZone(context));
        Progress progress = Connection.epistola()
                .start(Letters.catalog(letter), letter.getTemplate(), letter.getName(), data, language, returnTo);
        document.setRequestId(progress.request().toString());
        document.setLetterName(letter.getName());
        document.setStatus(DocumentStatus.Waiting);
        document.commit();
        return address(progress);
    }

    /** A fresh address of the form: each works once, and for minutes. */
    public String resume(Document document) {
        return address(Connection.epistola().progress(UUID.fromString(document.getRequestId())));
    }

    private static String address(Progress progress) {
        URI form = progress.form();
        if (form == null) {
            throw new IllegalStateException("It does not wait to be completed any more.");
        }
        return form.toString();
    }

    /** Asks how far the documents are and stores the PDFs that are ready. One that fails does not stop the others. */
    public List<IMendixObject> update(List<IMendixObject> documents) throws CoreException {
        Instant deadline = Instant.now().plus(PATIENCE);
        List<IMendixObject> result = new ArrayList<>();
        for (IMendixObject object : documents) {
            DocumentStatus status = Document.initialize(context, object).getStatus();
            if (status == DocumentStatus.Waiting || status == DocumentStatus.Busy) {
                try {
                    // A context of its own, so that the PDF is safe in the app before Epistola deletes it.
                    IContext own = Core.createSystemContext();
                    update(own, Document.load(own, object.getId()), deadline);
                } catch (EpistolaException | CoreException e) {
                    LOG.warn("A document could not be updated; the next time may succeed.", e);
                }
                result.add(Core.retrieveId(context, object.getId()));
            } else {
                result.add(object);
            }
        }
        return result;
    }

    private static void update(IContext own, Document document, Instant deadline) throws CoreException {
        if (document.getStatus() != DocumentStatus.Waiting && document.getStatus() != DocumentStatus.Busy) {
            return; // Another page or the scheduled event was first.
        }
        EpistolaDocuments epistola = Connection.epistola();
        UUID request = UUID.fromString(document.getRequestId());
        Progress progress = epistola.progress(request);
        while (progress.state() == State.BUSY && Instant.now().isBefore(deadline)) {
            pause();
            progress = epistola.progress(request);
        }
        switch (progress.state()) {
            case DONE -> {
                byte[] pdf = epistola.download(request);
                document.setStatus(DocumentStatus.Done);
                String name = DocumentGenerator.fileName(document.getLetterName());
                Core.storeFileDocumentContent(own, document.getMendixObject(), name, new ByteArrayInputStream(pdf));
                try {
                    epistola.forget(request);
                } catch (EpistolaException e) { // The app has its PDF, and that is what counts.
                    LOG.warn("Epistola still has a copy of a document that is stored in the app.", e);
                }
            }
            case FAILED -> {
                document.setProblem(progress.problem());
                end(document, DocumentStatus.Failed);
            }
            case CANCELLED -> end(document, DocumentStatus.Cancelled);
            case BUSY -> end(document, DocumentStatus.Busy);
            case WAITING -> {}
        }
    }

    private static void end(Document document, DocumentStatus status) throws CoreException {
        if (document.getStatus() != status) {
            document.setStatus(status);
            document.commit();
        }
    }

    private static void pause() {
        try {
            Thread.sleep(300);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new EpistolaException("Waiting for Epistola was interrupted.", e);
        }
    }
}
