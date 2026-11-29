-- Entrega 3: rol Secretaría (solo lectura). Idempotente.
INSERT INTO titulacion.roles (codigo, nombre, descripcion)
VALUES ('SECRETARIA', 'Secretaría', 'Consulta proyectos, estudiantes, docentes y defensas en solo lectura.')
ON CONFLICT (codigo) DO NOTHING;
