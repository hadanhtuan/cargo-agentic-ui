import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export interface Config {
  readonly aiServerUrl: string;
  readonly copilotKitUrl: string;
}

@Injectable({ providedIn: 'root' })
export class ConfigService {
  private readonly http = inject(HttpClient);

  private _aiServerUrl = 'http://localhost:3001';
  private _copilotKitUrl = 'http://localhost:3001/copilotkit';

  get aiServerUrl(): string {
    return this._aiServerUrl;
  }

  get copilotKitUrl(): string {
    return this._copilotKitUrl;
  }

  async load(configPath = '/config.json'): Promise<void> {
    const config = await firstValueFrom(this.http.get<Config>(configPath));
    this._aiServerUrl = config.aiServerUrl;
    this._copilotKitUrl = config.copilotKitUrl;
  }
}
