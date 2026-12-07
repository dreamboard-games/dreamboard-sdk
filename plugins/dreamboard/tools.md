# Dreamboard MCP tool reference

These tools appear in the [prototype workflows](examples.md). A connected assistant can inspect the full input schema for each tool.

## `apply_project_changes`

Apply project changes

Required arguments: `changes`, `commit_message`, `expected_head_oid`, `project_id`.

## `create_card`

Create card

Required arguments: `card`, `expected_saved_revision_id`, `project_id`, `request_id`.

## `create_card_type`

Create card type

Required arguments: `edit`, `expected_saved_revision_id`, `project_id`, `request_id`.

## `create_project`

Create blank project

Required arguments: `request_id`.

## `customise_project`

Customise project

Required arguments: `expected_saved_revision_id`, `project_id`, `request_id`.

## `get_export_link`

Get card export link

Required arguments: `expected_saved_revision_id`, `project_id`.

## `get_playtest_link`

Get playtest link

Required arguments: `expected_saved_revision_id`, `project_id`.

## `import_cards`

Import cards

Required arguments: `expected_saved_revision_id`, `payload`, `project_id`, `request_id`.

## `list_projects`

List projects

## `list_templates`

List templates

## `preview_cards`

Preview cards

Required arguments: `expected_saved_revision_id`, `project_id`, `targets`.

## `read_build_status`

Read build status

Required arguments: `commit_oid`, `project_id`.

## `read_guide`

Read Dreamboard guide

## `read_project`

Read project

Required arguments: `project_id`.

## `read_project_source`

Read project source

Required arguments: `project_id`.

## `remix_template`

Remix template

Required arguments: `request_id`, `source_digest`, `template_id`.

## `update_card`

Update card

Required arguments: `edits`, `expected_saved_revision_id`, `project_id`, `request_id`.

## `update_card_type_template`

Update card type template

Required arguments: `edit`, `expected_saved_revision_id`, `project_id`, `request_id`.

## `update_rulebook`

Update rulebook

Required arguments: `edit`, `expected_saved_revision_id`, `project_id`, `request_id`.

## `update_table_setup`

Update table setup

Required arguments: `changes`, `expected_saved_revision_id`, `project_id`, `request_id`.
