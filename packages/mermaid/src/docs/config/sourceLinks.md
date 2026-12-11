# Source Links

Source links turn diagram elements into links to the code they describe. Clicking a class, a class member, a state or a flowchart node opens the file at the right line in your editor.

The feature is opt-in. Nothing changes unless `sourceLinks.links` is set.

## Usage

Map element ids to file locations in the diagram's frontmatter:

```yaml
---
config:
  sourceLinks:
    root: /home/me/src/my-service
    links:
      Auction: src/main/java/com/example/Auction.java:10
      Auction.run: src/main/java/com/example/Auction.java:16
      AuctionImpl: src/main/java/com/example/AuctionImpl.java:37
---
classDiagram
class Auction {
+run(ads) List
}
class AuctionImpl
Auction <|.. AuctionImpl
```

The same object works in an `init` directive or in `mermaid.initialize()`:

```
%%{init: {'sourceLinks': {'links': {'Idle': '/repo/src/Machine.java:42'}}}}%%
```

## Keys

Each key in `links` names one element:

| Key                    | Element                                              |
| ---------------------- | ---------------------------------------------------- |
| `NodeId`               | A flowchart node or subgraph id                      |
| `StateId`              | A state, including composite states and choice nodes |
| `ClassName`            | A whole class box                                    |
| `ClassName.memberName` | One attribute or method line of a class              |

A member key matches lines that start with the name (`+run(ads)`, `cost`) or fields that end with it (`-Auction auction`). When a class and some of its members are both linked, each member line opens its own location and the rest of the box opens the class location.

## Values

Each value is one of:

- `path:line`, for example `src/Auction.java:16`
- `path`, which opens line 1
- a full URL with its own scheme, such as `https://github.com/org/repo/blob/main/Auction.java#L16`, used as is

Relative paths are joined to `root`.

## Options

| Option        | Default                      | Description                           |
| ------------- | ---------------------------- | ------------------------------------- |
| `links`       | none                         | Map of element id to location         |
| `root`        | none                         | Directory prepended to relative paths |
| `urlTemplate` | `vscode://file{path}:{line}` | URL built for each location           |
| `target`      | none                         | Link target such as `_blank`          |

`urlTemplate` placeholders:

- `{path}`: absolute path, starting with `/`
- `{relPath}`: the path as written in `links`
- `{line}`: line number, `1` when none is given

Templates for common editors:

| Editor        | `urlTemplate`                               |
| ------------- | ------------------------------------------- |
| VS Code       | `vscode://file{path}:{line}`                |
| Cursor        | `cursor://file{path}:{line}`                |
| IntelliJ IDEA | `idea://open?file={path}&line={line}`       |
| Sublime Text  | `subl://open?url=file://{path}&line={line}` |
| Vim           | `vim://file{path}:{line}`                   |

## Security

Source links are kept at every `securityLevel` except `sandbox`. Under `strict` and `antiscript` the sanitizer normally removes links with editor schemes like `vscode://`; it keeps exactly the URLs built from `sourceLinks` and still removes every other unknown link. URLs using `javascript:`, `data:` or `vbscript:` are never emitted.

## Rendered SVG files

Links are written into the SVG, so they work wherever the SVG is opened as a document, for example with the Mermaid CLI:

```bash
mmdc -i diagram.mmd -o diagram.svg
open -a "Google Chrome" diagram.svg
```

Vim has no built-in URL handler, so `vim://` links need a handler registered for the scheme, such as a small macOS app that runs `vim +{line} {path}`.

The first time you click an editor link, the browser asks whether to open the editor. An SVG embedded with `<img>` cannot be clicked; open it directly or inline it in the page.
