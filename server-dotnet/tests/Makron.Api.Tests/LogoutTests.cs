using System.Net;
using System.Net.Http.Json;

namespace Makron.Api.Tests;

public class LogoutTests(MakronFactory factory) : IClassFixture<MakronFactory>
{
    [Fact]
    public async Task After_a_logout_the_browser_has_no_session()
    {
        var ada = await factory.LoginAs("ada@turtle.test");
        var res = await ada.PostAsync("/api/logout", null);
        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await ada.GetAsync("/api/me")).StatusCode);
    }

    [Fact]
    public async Task A_logout_leaves_the_persons_other_browsers_alone()
    {
        var laptop = await factory.LoginAs("ada@turtle.test");
        var phone = await factory.LoginAs("ada@turtle.test");
        await laptop.PostAsync("/api/logout", null);
        Assert.Equal(HttpStatusCode.OK, (await phone.GetAsync("/api/me")).StatusCode);
    }

    // A session that has already ended must still get to the login screen.
    [Fact]
    public async Task A_logout_without_a_session_is_fine()
    {
        var res = await factory.CreateClient().PostAsync("/api/logout", null);
        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
    }

    // A link or an image on another site can make a browser send a GET.
    [Fact]
    public async Task A_get_does_not_log_out()
    {
        var ada = await factory.LoginAs("ada@turtle.test");
        var res = await ada.GetAsync("/api/logout");
        Assert.Equal(HttpStatusCode.MethodNotAllowed, res.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await ada.GetAsync("/api/me")).StatusCode);
    }
}
