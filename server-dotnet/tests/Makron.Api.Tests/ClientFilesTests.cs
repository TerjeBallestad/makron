using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace Makron.Api.Tests;

// The server with a built client next to it, as in the image.
public class ClientFilesTests(MakronFactory factory) : IClassFixture<MakronFactory>, IDisposable
{
    private readonly DirectoryInfo _root = Directory.CreateTempSubdirectory("makron-client-");

    private HttpClient Server()
    {
        File.WriteAllText(Path.Combine(_root.FullName, "index.html"), "<title>Makron</title>");
        Directory.CreateDirectory(Path.Combine(_root.FullName, "assets"));
        File.WriteAllText(Path.Combine(_root.FullName, "assets", "index-abc123.js"), "1");
        return factory.WithWebHostBuilder(b => b.UseWebRoot(_root.FullName)).CreateClient();
    }

    [Fact]
    public async Task The_front_page_is_the_client_and_is_asked_for_again_after_an_update()
    {
        var res = await Server().GetAsync("/");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal("text/html", res.Content.Headers.ContentType!.MediaType);
        Assert.Contains("Makron", await res.Content.ReadAsStringAsync());
        Assert.True(res.Headers.CacheControl!.NoCache);
    }

    [Fact]
    public async Task A_file_with_a_hash_in_its_name_is_kept()
    {
        var res = await Server().GetAsync("/assets/index-abc123.js");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal(TimeSpan.FromDays(365), res.Headers.CacheControl!.MaxAge);
    }

    [Theory]
    [InlineData("/api/nothing")]
    [InlineData("/assets/index-old.js")]
    public async Task What_is_not_there_is_not_the_client(string path)
    {
        var res = await Server().GetAsync(path);
        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
    }

    public void Dispose() => _root.Delete(recursive: true);
}
