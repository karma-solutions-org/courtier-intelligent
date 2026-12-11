import { Observable, of } from 'rxjs';
import { StorageProvider } from '../../../providers/storage.provider';

/** Faux `StorageProvider` : enregistre chaque appel (méthode, chemin) et rend une URL construite à partir du chemin. */
export class FakeStorageProvider extends StorageProvider {
  readonly calls: { method: 'upload' | 'getUrl' | 'delete'; path: string; file?: Blob }[] = [];

  upload(path: string, file: Blob): Observable<string> {
    this.calls.push({ method: 'upload', path, file });
    return of(`https://storage.test/${path}`);
  }

  getUrl(path: string): Observable<string> {
    this.calls.push({ method: 'getUrl', path });
    return of(`https://storage.test/${path}`);
  }

  delete(path: string): Observable<void> {
    this.calls.push({ method: 'delete', path });
    return of(undefined);
  }
}
