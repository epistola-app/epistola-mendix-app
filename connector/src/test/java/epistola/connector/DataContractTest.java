package epistola.connector;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import epistola.connector.DataContract.Field;
import epistola.connector.DataContract.Type;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

class DataContractTest {

    /** The fields of a schema, in JSON with single quotes. */
    static List<Field> fields(String schema) {
        try {
            return DataContract.fields(new ObjectMapper()
                    .readValue(schema.replace('\'', '"'), new TypeReference<Map<String, Object>>() {}));
        } catch (JsonProcessingException e) {
            throw new IllegalArgumentException(e);
        }
    }

    @Test
    void readsGroupsListsAndTypes() {
        assertEquals(
                List.of(
                        new Field("policyNumber", "Policy number", Type.TEXT, true, null),
                        new Field("customer/fullName", "Customer › Name of the customer", Type.TEXT, true, null),
                        new Field("customer/since", "Customer › Since", Type.DATE, false, null),
                        new Field("coverages", "Coverages", Type.LIST, false, null),
                        new Field("coverages/*/amount", "Coverages › Amount", Type.NUMBER, false, "coverages"),
                        new Field("madeAt", "Made at", Type.DATE_TIME, false, null),
                        new Field("pages", "Pages", Type.INTEGER, false, null),
                        new Field("final", "Final", Type.BOOLEAN, false, null)),
                fields("""
                        {'type': 'object', 'required': ['policyNumber', 'customer'], 'properties': {
                          'policyNumber': {'type': 'string'},
                          'customer': {'type': 'object', 'required': ['fullName'], 'properties': {
                            'fullName': {'type': 'string', 'title': 'Name of the customer'},
                            'since': {'type': 'string', 'format': 'date'}}},
                          'coverages': {'type': 'array', 'items': {'type': 'object', 'required': ['amount'],
                            'properties': {'amount': {'type': 'number'}}}},
                          'madeAt': {'type': 'string', 'format': 'date-time'},
                          'pages': {'type': ['integer', 'null']},
                          'final': {'type': 'boolean'}}}"""));
    }

    @Test
    void followsReferencesInTheSchema() {
        assertEquals(
                List.of(
                        new Field("sender/city", "From › City", Type.TEXT, false, null),
                        new Field("receiver/city", "Receiver › City", Type.TEXT, false, null)),
                fields("""
                        {'$defs': {'address': {'type': 'object', 'properties': {'city': {'type': 'string'}}}},
                         'properties': {
                           'sender': {'$ref': '#/$defs/address', 'title': 'From'},
                           'receiver': {'$ref': '#/$defs/address'}}}"""));
    }

    @Test
    void followsAReferenceAtTheTop() {
        assertEquals(List.of(new Field("city", "City", Type.TEXT, true, null)), fields("""
                        {'$ref': '#/$defs/Letter', '$defs': {'Letter': {
                          'type': 'object', 'required': ['city'], 'properties': {'city': {'type': 'string'}}}}}"""));
    }

    @Test
    void knowsWhatAPartNeedsOnceItIsThere() {
        List<Field> fields = fields("""
                {'required': ['number'], 'properties': {
                  'number': {'type': 'string'},
                  'customer': {'type': 'object', 'required': ['id', 'address'], 'properties': {
                    'id': {'type': 'string'}, 'name': {'type': 'string'},
                    'address': {'type': 'object', 'required': ['street'], 'properties': {'street': {'type': 'string'}}}}},
                  'claims': {'type': 'array', 'items': {'type': 'object', 'required': ['amount'], 'properties': {
                    'amount': {'type': 'number'}, 'date': {'type': 'string'}}}}}}""");
        assertEquals(Set.of("number"), DataContract.needed(fields, Set.of()));
        assertEquals(
                Set.of("number", "customer/id", "customer/address/street"),
                DataContract.needed(fields, Set.of("number", "customer/name")));
        assertEquals(Set.of("number", "claims/*/amount"), DataContract.needed(fields, Set.of("claims")));
    }

    @Test
    void doesNotHideWhatItCannotFill() {
        assertEquals(
                List.of(Type.OTHER, Type.OTHER, Type.OTHER, Type.OTHER),
                fields("""
                        {'properties': {
                          'text': {'$ref': 'https://epistola.app/schemas/richtext-block-v1.json'},
                          'either': {'type': ['string', 'number']},
                          'names': {'type': 'array', 'items': {'type': 'string'}},
                          'free': {'type': 'object'}}}""").stream().map(Field::type).toList());
    }

    @Test
    void stopsInASchemaThatRefersToItself() {
        List<Field> fields = fields("""
                {'$defs': {'person': {'type': 'object', 'properties': {
                   'name': {'type': 'string'}, 'parent': {'$ref': '#/$defs/person'}}}},
                 'properties': {'person': {'$ref': '#/$defs/person'}, 'loop': {'$ref': '#/properties/loop'}}}""");
        assertTrue(fields.size() < 20, fields.toString());
    }

    @Test
    void hasNoFieldsWithoutASchema() {
        assertEquals(List.of(), DataContract.fields(Map.of()));
    }
}
