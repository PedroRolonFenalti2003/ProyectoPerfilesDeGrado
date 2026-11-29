-- Entrega 1: rol DAAP y base del flujo de aprobación previo a la defensa. Idempotente.
INSERT INTO titulacion.roles (codigo, nombre, descripcion)
VALUES ('DAAP', 'DAAP', 'Aprueba el documento privado antes de la defensa.')
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO titulacion.estados_proyecto (codigo, nombre, descripcion, es_final, permite_edicion_estudiante, color_referencial)
VALUES ('PENDIENTE_APROBACION_DAAP', 'Pendiente de aprobación DAAP', 'El documento privado espera la decisión del DAAP.', false, false, 'amarillo')
ON CONFLICT (codigo) DO NOTHING;

-- ADD COLUMN IF NOT EXISTS toma ACCESS EXCLUSIVE aunque la columna exista; se consulta el catálogo antes.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'titulacion' AND table_name = 'rondas_revision' AND column_name = 'es_daap') THEN
    ALTER TABLE titulacion.rondas_revision ADD COLUMN es_daap boolean NOT NULL DEFAULT false;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'titulacion' AND table_name = 'rondas_revision' AND column_name = 'habilitar_con_defensa') THEN
    ALTER TABLE titulacion.rondas_revision ADD COLUMN habilitar_con_defensa boolean NOT NULL DEFAULT false;
  END IF;
END $$;

-- La asignación por proyecto usa un enum; sin este valor no se puede asignar DAAP.
ALTER TYPE titulacion.tipo_asignacion ADD VALUE IF NOT EXISTS 'DAAP';
