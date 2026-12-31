using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Makron.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddMemberRoles : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "deactivated_at",
                table: "memberships",
                type: "timestamp with time zone",
                nullable: true);

            // Memberships that exist already become employees: the choice that gives nobody
            // rights by accident.
            migrationBuilder.AddColumn<string>(
                name: "role",
                table: "memberships",
                type: "text",
                nullable: false,
                defaultValue: "employee");

            migrationBuilder.AddCheckConstraint(
                name: "ck_memberships_role",
                table: "memberships",
                sql: "role IN ('admin', 'employee')");

            // Login now looks an email up in lower case, so the stored ones must be too.
            migrationBuilder.Sql("UPDATE users SET email = lower(trim(email));");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_memberships_role",
                table: "memberships");

            migrationBuilder.DropColumn(
                name: "deactivated_at",
                table: "memberships");

            migrationBuilder.DropColumn(
                name: "role",
                table: "memberships");
        }
    }
}
