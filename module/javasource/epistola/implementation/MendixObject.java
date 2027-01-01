package epistola.implementation;

import com.mendix.core.Core;
import com.mendix.core.objectmanagement.member.MendixDateTime;
import com.mendix.core.objectmanagement.member.MendixEnum;
import com.mendix.systemwideinterfaces.core.IContext;
import com.mendix.systemwideinterfaces.core.IMendixObject;
import com.mendix.systemwideinterfaces.core.meta.IMetaEnumValue;
import epistola.connector.SourceObject;
import java.util.List;

/** An object of the running app, as the connector reads it. */
record MendixObject(IContext context, IMendixObject object) implements SourceObject {

    @Override
    public boolean isA(String entity) {
        return object.isInstanceOf(entity);
    }

    @Override
    public Object attribute(String qualifiedName) {
        return object.getValue(context, memberName(qualifiedName));
    }

    @Override
    public boolean isLocalized(String qualifiedName) {
        return !(object.getMember(memberName(qualifiedName)) instanceof MendixDateTime date) || date.shouldLocalize();
    }

    @Override
    public String caption(String qualifiedName, String language) {
        MendixEnum member = (MendixEnum) object.getMember(memberName(qualifiedName));
        String value = member.getValue(context);
        IMetaEnumValue definition = member.getEnumeration().getEnumValues().get(value);
        // A value that a newer version of the app no longer has can still be in the database.
        return definition == null ? value : Core.getInternationalizedString(language, definition.getI18NCaptionKey());
    }

    /** Mendix finds the direction itself, except between objects of one entity: then it goes from parent to child. */
    @Override
    public List<MendixObject> associated(String association, String entity) {
        return Core.retrieveByPath(context, object, association).stream()
                .filter(other -> other.isInstanceOf(entity))
                .map(other -> new MendixObject(context, other))
                .toList();
    }

    private static String memberName(String qualifiedName) {
        return qualifiedName.substring(qualifiedName.lastIndexOf('.') + 1);
    }
}
