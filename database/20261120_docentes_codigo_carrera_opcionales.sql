-- El docente ya no registra código ni carrera. Se aplica también inline en ensureRegistrationSchema().
ALTER TABLE titulacion.docentes
  ALTER COLUMN carrera_id DROP NOT NULL,
  ALTER COLUMN codigo_docente DROP NOT NULL;
