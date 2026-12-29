-- Run once in the populated enterprise_hrms_alpha database after checking for equivalent indexes.
-- Composite keys support tenant-scoped exact and left-anchored name searches.
CREATE INDEX ix_directory_employee_first ON employees (tenant_id, first_name);
CREATE INDEX ix_directory_employee_last ON employees (tenant_id, last_name);
CREATE INDEX ix_directory_employee_full ON employees (tenant_id, full_name);
CREATE INDEX ix_directory_project ON projects (tenant_id, project_name);
CREATE INDEX ix_directory_department ON departments (tenant_id, department_name);
CREATE INDEX ix_directory_location ON company_locations (tenant_id, location_name);
CREATE INDEX ix_directory_team ON teams (tenant_id, team_name);
