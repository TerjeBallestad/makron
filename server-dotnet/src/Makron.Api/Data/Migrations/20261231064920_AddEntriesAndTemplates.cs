using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Makron.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddEntriesAndTemplates : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "entries",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    assignment_id = table.Column<Guid>(type: "uuid", nullable: false),
                    membership_id = table.Column<Guid>(type: "uuid", nullable: false),
                    entry_date = table.Column<DateOnly>(type: "date", nullable: false),
                    minutes = table.Column<int>(type: "integer", nullable: false),
                    start_time = table.Column<TimeOnly>(type: "time without time zone", nullable: true),
                    end_time = table.Column<TimeOnly>(type: "time without time zone", nullable: true),
                    label = table.Column<string>(type: "text", nullable: false),
                    note = table.Column<string>(type: "text", nullable: false),
                    billable = table.Column<bool>(type: "boolean", nullable: true),
                    edited_by_admin = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_entries", x => x.id);
                    table.CheckConstraint("ck_entries_minutes", "minutes BETWEEN 1 AND 1440");
                    table.CheckConstraint("ck_entries_start_and_end", "(start_time IS NULL) = (end_time IS NULL)");
                    table.ForeignKey(
                        name: "fk_entries_assignments_assignment_id_membership_id",
                        columns: x => new { x.assignment_id, x.membership_id },
                        principalTable: "assignments",
                        principalColumns: new[] { "id", "membership_id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "task_templates",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    membership_id = table.Column<Guid>(type: "uuid", nullable: false),
                    assignment_id = table.Column<Guid>(type: "uuid", nullable: true),
                    label = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_task_templates", x => x.id);
                    table.ForeignKey(
                        name: "fk_task_templates_assignments_assignment_id_membership_id",
                        columns: x => new { x.assignment_id, x.membership_id },
                        principalTable: "assignments",
                        principalColumns: new[] { "id", "membership_id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_task_templates_memberships_membership_id",
                        column: x => x.membership_id,
                        principalTable: "memberships",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "ix_entries_assignment_id_membership_id",
                table: "entries",
                columns: new[] { "assignment_id", "membership_id" });

            migrationBuilder.CreateIndex(
                name: "ix_entries_membership_id_entry_date",
                table: "entries",
                columns: new[] { "membership_id", "entry_date" });

            migrationBuilder.CreateIndex(
                name: "ix_task_templates_assignment_id_membership_id",
                table: "task_templates",
                columns: new[] { "assignment_id", "membership_id" });

            migrationBuilder.CreateIndex(
                name: "ix_task_templates_membership_id",
                table: "task_templates",
                column: "membership_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "entries");

            migrationBuilder.DropTable(
                name: "task_templates");
        }
    }
}
