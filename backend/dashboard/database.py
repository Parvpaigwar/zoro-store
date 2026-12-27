"""The database, for the super admin: tables, rows (which can be edited), how tables are linked, and SELECT queries.

Reading runs in a transaction PostgreSQL itself keeps read-only, and which is always rolled back.
Editing changes one row at a time and skips the shop's own rules, such as putting stock back.

Names of tables and columns can't be sent as query values, so they are always checked against
the real tables first and then quoted with quote(). Values are always sent apart from the SQL, as %s.
"""
import json
import logging
import math
import re
from contextlib import contextmanager
from datetime import date, datetime, time
from decimal import Decimal

import psycopg
from django.apps import apps
from django.db import DatabaseError, connection, transaction

from core.errors import ApiError
from core.helpers import clean_page, clean_text, count_pages

log = logging.getLogger('store')
PAGE_SIZE = 50
SQL_ROWS = 500
MAX_TEXT = 5000
SECRET = re.compile(r'password|secret|token', re.I)
MASK = '••••••'
LOCKED_TABLES = {'store_admin', 'django_migrations'}  # accounts are managed on the Team page, migrations by Django
COMPARE = {'gt': '>', 'gte': '>=', 'lt': '<', 'lte': '<='}
# Functions that reach outside the tables (server files, other sessions, nested SQL), and the table holding password hashes.
BLOCKED = re.compile(
    r'\b(?!pg_(?:size_pretty|table_size|total_relation_size|relation_size|typeof)\b)(?:pg_\w+|lo_\w+|dblink\w*|set_config|\w+_to_xml\w*)"?\s*\(|U&["\']',
    re.I,
)


def quote(name):
    return connection.ops.quote_name(name)


# --- transactions -----------------------------------------------------------------------------------------------


def database_error(error):
    message = str(error).strip()[:500]
    return ApiError(400, message or 'The query failed')


@contextmanager
def read_only():
    try:
        with transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute('SET TRANSACTION READ ONLY')
                cursor.execute("SET LOCAL statement_timeout = '8s'")
                yield cursor
            transaction.set_rollback(True)
    except (DatabaseError, psycopg.Error) as error:
        raise database_error(error) from None


@contextmanager
def writing():
    try:
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute("SET LOCAL statement_timeout = '8s'")
            yield cursor
    except (DatabaseError, psycopg.Error) as error:
        raise database_error(error) from None


# --- tables and columns -----------------------------------------------------------------------------------------


def read_tables(cursor):
    """Returns {table name: {name, editable, columns, indexes}}."""
    tables = {}
    add_columns(cursor, tables)
    add_keys(cursor, tables)
    add_indexes(cursor, tables)
    return tables


def add_columns(cursor, tables):
    cursor.execute("""
        SELECT c.relname, a.attname, format_type(a.atttypid, a.atttypmod), NOT a.attnotnull, pg_get_expr(d.adbin, d.adrelid)
        FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
        LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
        WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
        ORDER BY c.relname, a.attnum""")
    for table, name, kind, nullable, default in cursor.fetchall():
        if table not in tables:
            tables[table] = {'name': table, 'editable': table not in LOCKED_TABLES, 'columns': [], 'indexes': []}
        tables[table]['columns'].append({
            'name': name,
            'type': kind,
            'nullable': nullable,
            'default': default,
            'primary': False,
            'references': None,
            'secret': bool(SECRET.search(name)),
        })


def add_keys(cursor, tables):
    """Marks primary keys, and the columns that point to another table."""
    cursor.execute("""
        SELECT c.relname, con.contype, a.attname, fc.relname, fa.attname
        FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid
        CROSS JOIN LATERAL unnest(con.conkey) WITH ORDINALITY k(num, i)
        JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = k.num
        LEFT JOIN pg_class fc ON fc.oid = con.confrelid
        LEFT JOIN pg_attribute fa ON fa.attrelid = con.confrelid AND fa.attnum = con.confkey[k.i]
        WHERE c.relnamespace = 'public'::regnamespace AND con.contype IN ('p', 'f')""")
    for table, kind, name, to_table, to_column in cursor.fetchall():
        if table not in tables:
            continue
        is_primary = kind in ('p', b'p')
        for column in tables[table]['columns']:
            if column['name'] != name:
                continue
            if is_primary:
                column['primary'] = True
            elif to_table in tables:
                column['references'] = {'table': to_table, 'column': to_column}


def add_indexes(cursor, tables):
    cursor.execute("SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY indexname")
    for table, name, definition in cursor.fetchall():
        if table in tables:
            tables[table]['indexes'].append({'name': name, 'definition': definition})


def find_table(cursor, name):
    table = read_tables(cursor).get(name)
    if not table:
        raise ApiError(404, 'Table not found')
    return table


def get_schema():
    with read_only() as cursor:
        tables = read_tables(cursor)
        for name, table in tables.items():
            cursor.execute(f'SELECT count(*), pg_total_relation_size(%s::regclass) FROM {quote(name)}', [f'public.{quote(name)}'])
            table['rows'], table['bytes'] = cursor.fetchone()
        cursor.execute("SELECT current_database(), current_setting('server_version')")
        database, version = cursor.fetchone()
    return {'database': database, 'version': version, 'tables': list(tables.values())}


# --- reading rows -----------------------------------------------------------------------------------------------


def make_filter(params, columns):
    """One filter: ?column=&op=&value=   Returns (SQL, values)."""
    column = columns.get(params.get('column'))
    if not column:
        return '', []
    if column['secret']:
        raise ApiError(400, 'This column is hidden')

    name = quote(column['name'])
    operator = params.get('op')
    value = params.get('value', '')[:500]

    if operator == 'null':
        return f'WHERE {name} IS NULL', []
    if operator == 'notnull':
        return f'WHERE {name} IS NOT NULL', []
    if operator in COMPARE:
        return f'WHERE {name} {COMPARE[operator]} {placeholder(column)}', [value]
    if operator == 'eq':
        return f'WHERE {name}::text = %s', [value]
    if operator == 'neq':
        return f'WHERE {name}::text IS DISTINCT FROM %s', [value]

    # Contains. The \ makes % and _ ordinary characters.
    escaped = re.sub(r'([\\%_])', r'\\\1', value)
    return f'WHERE {name}::text ILIKE %s', [f'%{escaped}%']


def make_order(table_name, params, columns):
    """Named with the table, or PostgreSQL would sort by the text version selected in get_rows."""
    table = quote(table_name)
    order = []

    sort = columns.get(params.get('sort'))
    if sort and not sort['secret']:
        direction = 'DESC' if params.get('dir') == 'desc' else 'ASC'
        order.append(f"{table}.{quote(sort['name'])} {direction} NULLS LAST")
    elif 'created_at' in columns:
        order.append(f'{table}.created_at DESC')

    # The primary key last, so rows never jump between pages
    for column in columns.values():
        if column['primary']:
            order.append(f"{table}.{quote(column['name'])}")

    if not order:
        return ''
    return 'ORDER BY ' + ', '.join(order)


def make_select(columns):
    """Secrets never leave the database. As text, every value can be sent back unchanged when a row is edited."""
    parts = []
    for column in columns.values():
        if column['secret']:
            parts.append(f"'{MASK}'")
        else:
            parts.append(f"{quote(column['name'])}::text")
    return ', '.join(parts)


def get_rows(name, params):
    page = clean_page(params.get('page'))
    offset = (page - 1) * PAGE_SIZE

    with read_only() as cursor:
        table = find_table(cursor, name)
        columns = {column['name']: column for column in table['columns']}
        where, values = make_filter(params, columns)
        order = make_order(name, params, columns)
        selected = make_select(columns)

        cursor.execute(f'SELECT count(*) FROM {quote(name)} {where}', values)
        total = cursor.fetchone()[0]
        cursor.execute(f'SELECT {selected} FROM {quote(name)} {where} {order} LIMIT {PAGE_SIZE} OFFSET {offset}', values)
        rows = cursor.fetchall()

    return {
        'columns': list(columns),
        'rows': rows,
        'total': total,
        'page': page,
        'pages': count_pages(total, PAGE_SIZE),
    }


# --- editing rows -----------------------------------------------------------------------------------------------


def placeholder(column):
    """The value arrives as text, and PostgreSQL turns it into the column's own type."""
    return f"%s::text::{column['type']}"


def find_editable_table(cursor, name):
    """Returns (columns, name of the primary key)."""
    table = find_table(cursor, name)
    primary_keys = [column['name'] for column in table['columns'] if column['primary']]
    if not table['editable'] or len(primary_keys) != 1:
        raise ApiError(400, 'This table cannot be edited here')
    columns = {column['name']: column for column in table['columns']}
    return columns, primary_keys[0]


def check_values(values, columns):
    """Returns a copy of {column: text or None}."""
    if not isinstance(values, dict):
        raise ApiError(400, 'Unknown column')
    for name in values:
        if name not in columns or columns[name]['secret']:
            raise ApiError(400, 'Unknown column')
    for value in values.values():
        if value is not None and not isinstance(value, str):
            raise ApiError(400, 'Invalid value')
    return dict(values)


def update_row(admin, name, key, changes):
    with writing() as cursor:
        columns, primary_key = find_editable_table(cursor, name)
        changes = check_values(changes, columns)
        if not changes or primary_key in changes:
            raise ApiError(400, 'Nothing to change')

        assignments = [f'{quote(column)} = {placeholder(columns[column])}' for column in changes]
        if 'updated_at' in columns and 'updated_at' not in changes:
            assignments.append('updated_at = now()')

        cursor.execute(
            f"UPDATE {quote(name)} SET {', '.join(assignments)} WHERE {quote(primary_key)} = {placeholder(columns[primary_key])}",
            [*changes.values(), str(key)],
        )
        if not cursor.rowcount:
            raise ApiError(404, 'Row not found')
    log.warning('Database edit by %s: %s %s changed %s', admin.email, name, key, ', '.join(changes))
    return {'ok': True}


def insert_row(admin, name, values):
    with writing() as cursor:
        columns, primary_key = find_editable_table(cursor, name)
        values = check_values(values, columns)
        add_defaults(name, values, columns)
        if not values:
            raise ApiError(400, 'Fill in at least one column')

        names = ', '.join(quote(column) for column in values)
        placeholders = ', '.join(placeholder(columns[column]) for column in values)
        cursor.execute(
            f'INSERT INTO {quote(name)} ({names}) VALUES ({placeholders}) RETURNING {quote(primary_key)}::text',
            list(values.values()),
        )
        key = cursor.fetchone()[0]
    log.warning('Database edit by %s: %s %s added', admin.email, name, key)
    return {'key': key}


def add_defaults(table_name, values, columns):
    """Columns left out get the same defaults the shop's own code uses."""
    model = find_model(table_name)
    if not model:
        return
    for field in model._meta.concrete_fields:
        if field.column in values or field.column not in columns:
            continue
        sets_time_itself = getattr(field, 'auto_now', False) or getattr(field, 'auto_now_add', False)
        if sets_time_itself:
            values[field.column] = 'now'
        elif field.has_default():
            values[field.column] = default_as_text(field.get_default())


def find_model(table_name):
    for model in apps.get_models():
        if model._meta.db_table == table_name:
            return model
    return None


def default_as_text(default):
    if default is None:
        return None
    if isinstance(default, (list, dict)):
        return json.dumps(default)
    return str(default)


def delete_row(admin, name, key):
    """PostgreSQL refuses when other rows still point to this one."""
    with writing() as cursor:
        columns, primary_key = find_editable_table(cursor, name)
        cursor.execute(f'DELETE FROM {quote(name)} WHERE {quote(primary_key)} = {placeholder(columns[primary_key])}', [str(key)])
        if not cursor.rowcount:
            raise ApiError(404, 'Row not found')
        cursor.execute('SET CONSTRAINTS ALL IMMEDIATE')  # report a broken link now, not at commit
    log.warning('Database edit by %s: %s %s deleted', admin.email, name, key)
    return {'ok': True}


# --- SELECT queries ---------------------------------------------------------------------------------------------


def run_query(sql):
    sql = clean_text(sql, 10000).rstrip('; \n\t')
    if not sql:
        raise ApiError(400, 'Write a query first (up to 10,000 characters)')
    if BLOCKED.search(sql):
        raise ApiError(400, 'This query uses a function that is not allowed here')
    if re.search(r'store_admin|password_hash', sql, re.I):
        raise ApiError(400, 'The admin accounts table can only be opened from the Tables view, where passwords are hidden')

    with read_only():
        # A cursor only accepts a query that returns rows. binary=True makes psycopg use the protocol
        # that refuses more than one statement, so the read-only transaction can't be ended from inside.
        with psycopg.Cursor(connection.connection) as cursor:
            cursor.execute(f'DECLARE admin_sql NO SCROLL CURSOR FOR {sql}', prepare=False, binary=True)
            cursor.execute(f'FETCH {SQL_ROWS + 1} FROM admin_sql', prepare=False, binary=True)
            columns = [column.name for column in cursor.description or []]
            rows = []
            for row in cursor.fetchall():
                rows.append([value_for_json(value) for value in row])
    return {'columns': columns, 'rows': rows[:SQL_ROWS], 'more': len(rows) > SQL_ROWS}


def value_for_json(value):
    if value is None or isinstance(value, (bool, int)):
        return value
    if isinstance(value, float):
        return value if math.isfinite(value) else str(value)  # JSON has no infinity
    if isinstance(value, (datetime, date, time)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, (bytes, memoryview)):
        return '<binary>'
    if isinstance(value, (dict, list, tuple)):
        value = json.dumps(value, ensure_ascii=False, default=str)

    text = str(value)
    if len(text) > MAX_TEXT:
        return text[:MAX_TEXT] + '…'
    return text
