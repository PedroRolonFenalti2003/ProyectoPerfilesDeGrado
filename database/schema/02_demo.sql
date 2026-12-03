-- Cuentas demo para Docker (una por rol). Contrasena publica: DemoUnivalle!2026
-- Solo para la base local del contenedor; nunca cargar en produccion.
INSERT INTO titulacion.usuarios (nombres, apellidos, correo, password_hash, email_confirmado_en, activo) VALUES
  ('Andrea',  'Administracion', 'admin.demo@univalle.edu',            '$2b$10$bPZ2D3R9EMT.DObpFSKjiu55j4hwCQnIdSOO7ENj2auUfp.wNCIna', now(), true),
  ('Ana',     'Quiroga',        'tutor.demo@univalle.edu',            '$2b$10$bPZ2D3R9EMT.DObpFSKjiu55j4hwCQnIdSOO7ENj2auUfp.wNCIna', now(), true),
  ('Sofia',   'Ledezma',        'revisor.demo@univalle.edu',          '$2b$10$bPZ2D3R9EMT.DObpFSKjiu55j4hwCQnIdSOO7ENj2auUfp.wNCIna', now(), true),
  ('Daniela', 'Aprobaciones',   'daap.demo@univalle.edu',             '$2b$10$bPZ2D3R9EMT.DObpFSKjiu55j4hwCQnIdSOO7ENj2auUfp.wNCIna', now(), true),
  ('Sandra',  'Secretaria',     'secretaria.demo@univalle.edu',       '$2b$10$bPZ2D3R9EMT.DObpFSKjiu55j4hwCQnIdSOO7ENj2auUfp.wNCIna', now(), true),
  ('Camila',  'Mendoza',        'estudiante.demo@est.univalle.edu',   '$2b$10$bPZ2D3R9EMT.DObpFSKjiu55j4hwCQnIdSOO7ENj2auUfp.wNCIna', now(), true);

INSERT INTO titulacion.usuario_roles (usuario_id, rol_id)
SELECT u.id, r.id
FROM (VALUES
  ('admin.demo@univalle.edu', 'ADMINISTRADOR'),
  ('tutor.demo@univalle.edu', 'TUTOR'),
  ('revisor.demo@univalle.edu', 'REVISOR'),
  ('daap.demo@univalle.edu', 'DAAP'),
  ('secretaria.demo@univalle.edu', 'SECRETARIA'),
  ('estudiante.demo@est.univalle.edu', 'ESTUDIANTE')
) AS m(correo, rol)
JOIN titulacion.usuarios u ON u.correo = m.correo
JOIN titulacion.roles r ON r.codigo = m.rol;

INSERT INTO titulacion.docentes (usuario_id, carrera_id, codigo_docente, especialidad)
SELECT u.id, (SELECT id FROM titulacion.carreras WHERE codigo = 'SIS'), m.codigo, 'Seguimiento y evaluacion de perfiles de grado'
FROM (VALUES ('tutor.demo@univalle.edu', 'DEMO-TUT-001'), ('revisor.demo@univalle.edu', 'DEMO-REV-001'), ('daap.demo@univalle.edu', 'DEMO-DAAP-001')) AS m(correo, codigo)
JOIN titulacion.usuarios u ON u.correo = m.correo;

INSERT INTO titulacion.estudiantes (usuario_id, carrera_id, registro_universitario)
SELECT u.id, (SELECT id FROM titulacion.carreras WHERE codigo = 'SIS'), 'DEMO-EST-001'
FROM titulacion.usuarios u WHERE u.correo = 'estudiante.demo@est.univalle.edu';
