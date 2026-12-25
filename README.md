# Finanzas

App web para llevar finanzas personales y del taller en Bs. Funciona como una app instalable en el celular.

Este repositorio contiene **solo el código de la web**. No guarda datos ni claves: la información vive en las hojas de Google de cada persona y se conecta desde la pantalla *Ajustes* con la dirección y la clave de su propio puente.

## Para quien la modifique

- Al publicar cualquier cambio, subir el número de `VERSION` en `sw.js`: la app abre desde lo guardado en el teléfono y solo así baja la versión nueva.
- Pruebas: `node --test pruebas/*.mjs`. Usan datos inventados; no poner datos reales en este repositorio.
- Letra Roboto incluida en `fuentes/`, con su licencia (SIL Open Font License 1.1).
