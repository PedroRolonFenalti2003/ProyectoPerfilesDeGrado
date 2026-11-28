-- Entrega 1: rol DAAP y base del flujo de aprobación previo a la defensa. Idempotente.
INSERT INTO titulacion.roles (codigo, nombre, descripcion)
VALUES ('DAAP', 'DAAP', 'Aprueba el documento privado antes de la defensa.')
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO titulacion.estados_proyecto (codigo, nombre, descripcion, es_final, permite_edicion_estudiante, color_referencial)
VALUES ('PENDIENTE_APROBACION_DAAP', 'Pendiente de aprobación DAAP', 'El documento privado espera la decisión del DAAP.', false, false, 'amarillo')
ON CONFLICT (codigo) DO NOTHING;

ALTER TABLE titulacion.rondas_revision ADD COLUMN IF NOT EXISTS es_daap boolean NOT NULL DEFAULT false;
ALTER TABLE titulacion.rondas_revision ADD COLUMN IF NOT EXISTS habilitar_con_defensa boolean NOT NULL DEFAULT false;

-- La asignación por proyecto usa un enum; sin este valor no se puede asignar DAAP.
ALTER TYPE titulacion.tipo_asignacion ADD VALUE IF NOT EXISTS 'DAAP';
