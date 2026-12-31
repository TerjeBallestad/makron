using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Makron.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddRunningTimers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "time_zone",
                table: "companies",
                type: "text",
                nullable: false,
                defaultValue: "Europe/Oslo");

            migrationBuilder.CreateTable(
                name: "running_timers",
                columns: table => new
                {
                    user_id = table.Column<Guid>(type: "uuid", nullable: false),
                    assignment_id = table.Column<Guid>(type: "uuid", nullable: false),
                    label = table.Column<string>(type: "text", nullable: false),
                    note = table.Column<string>(type: "text", nullable: false),
                    started_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_running_timers", x => x.user_id);
                    table.ForeignKey(
                        name: "fk_running_timers_assignments_assignment_id",
                        column: x => x.assignment_id,
                        principalTable: "assignments",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_running_timers_users_user_id",
                        column: x => x.user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "ix_running_timers_assignment_id",
                table: "running_timers",
                column: "assignment_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "running_timers");

            migrationBuilder.DropColumn(
                name: "time_zone",
                table: "companies");
        }
    }
}
