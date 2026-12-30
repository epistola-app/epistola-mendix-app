package policy.actions;

import com.mendix.core.Core;
import com.mendix.systemwideinterfaces.core.IContext;
import com.mendix.systemwideinterfaces.core.UserAction;
import policy.test.TestEndpoint;

public class StartTestEndpoint extends UserAction<java.lang.Boolean>
{
	@java.lang.Override
	public java.lang.Boolean executeAction() throws Exception
	{
		// BEGIN USER CODE
		Core.addRequestHandler("test/", new TestEndpoint());
		return true;
		// END USER CODE
	}
}
