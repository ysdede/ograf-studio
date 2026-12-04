# Scene renderer packages

A media fill may reference a 3D scene renderer while retaining its live texture source. The project
stores a renderer ID, API version, preset and authored parameters. It carries no executable source
or module URL. Studio preserves the scene fields if the renderer is unavailable and reports the
missing package on the affected layer and during export.

## Install on a Studio host

Publish the reviewed companion package under the Studio site's `scene-renderers/` directory.
For the development editor, use `apps/editor/public/scene-renderers/`. A standalone deployment can
copy the directory into the editor's built static root. Set `OGRAF_SCENE_RENDERER_DIR` to the same
directory on the MCP host when using authoring tools to save, certify or export.

```text
scene-renderers/
  index.json
  example.scene/
    renderer.js
```

The index is an array of objects with `id`, `apiVersion` and `sha256`. Version 1 renderer modules
are self-contained ES modules exporting asynchronous `createScene3d(document, paint)`. Studio
compares the module's SHA-256 with the trusted host index before loading it. Install only modules
reviewed by the Studio host administrator. An imported project cannot register a module or specify
where to download one.

The returned renderer has `render(background, width, height, sourceFrameMs, elapsedMs, paint,
exit, cue)` and `dispose()` methods. It returns a canvas containing keyed output. Use the live
Background and the supplied clocks when rendering, clear on an unavailable input, and release GPU
resources on disposal. The Studio timeline can author Source Frame keys. Realtime Play, Next and
Stop use the resolved Studio lifecycle and the renderer's motion settings.

The export includes only renderer modules referenced by the active template or coordinated set.
ZIP exports and standalone ElectroNode HTML carry the referenced module as an offline resource.
A receiver playing either form does not need the Studio companion installed.

The previously distributed StudioFX .ogs files identify `studiofx-bc2e48b`. Studio upgrades their
unversioned scene settings on open. Install the matching private companion on the shared Studio
host to edit them. The Studio repository contains the host API and compatibility path. The
companion's scenes, meshes and assets are distributed separately.
