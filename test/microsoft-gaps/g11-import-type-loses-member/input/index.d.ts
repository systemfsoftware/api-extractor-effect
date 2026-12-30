import { FooModule } from 'foo';

/** @public */
export interface Foo {
  prop: FooModule.FooClass;
  propImportType: import('foo').FooModule.FooClass;
}
