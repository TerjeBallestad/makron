using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Makron.Api.Data;

namespace Makron.Api.Tests;

public class MyCompaniesTests(MakronFactory factory) : IClassFixture<MakronFactory>
{
    [Fact]
    public async Task Somebody_in_two_companies_sees_both_before_choosing()
    {
        var carol = await factory.LoginAs("carol@both.test");
        var me = await carol.GetFromJsonAsync<MeBody>("/api/me");
        Assert.Null(me!.CompanyId);
        Assert.Equal(
            [new(factory.Other.Id, "Other AS"), new(factory.Turtle.Id, "Turtle AS")],
            me.Companies
        );
    }

    [Fact]
    public async Task Both_are_still_listed_after_choosing_one()
    {
        var carol = await factory.LoginInTurtle("carol@both.test");
        var me = await carol.GetFromJsonAsync<MeBody>("/api/me");
        Assert.Equal(factory.Turtle.Id, me!.CompanyId);
        Assert.Equal(2, me.Companies.Count);
    }

    [Fact]
    public async Task Nobody_sees_a_company_they_are_not_in()
    {
        var ada = await factory.LoginAs("ada@turtle.test");
        var me = await ada.GetFromJsonAsync<MeBody>("/api/me");
        Assert.Equal([new(factory.Turtle.Id, "Turtle AS")], me!.Companies);
    }

    [Fact]
    public async Task A_company_that_deactivated_the_person_is_not_listed()
    {
        var email = await factory.NewPerson();
        await factory.WithDb(async db =>
        {
            var user = await db.Users.SingleAsync(u => u.Email == email);
            db.Add(
                new Membership
                {
                    UserId = user.Id,
                    CompanyId = factory.Other.Id,
                    DeactivatedAt = DateTimeOffset.UtcNow,
                }
            );
            return await db.SaveChangesAsync();
        });
        var http = await factory.LoginAs(email);
        var me = await http.GetFromJsonAsync<MeBody>("/api/me");
        Assert.Equal([new(factory.Turtle.Id, "Turtle AS")], me!.Companies);
    }

    private record CompanyBody(Guid Id, string Name);

    private record MeBody(Guid? CompanyId, List<CompanyBody> Companies);
}
